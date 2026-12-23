/**
 * WebSocket 网关 —— socket.io 消息路由 + 房间事件桥接。
 *
 * C→S：join / createRoom / ready / start / action / rematch / reconnect / ping
 * S→C：joined / roomUpdate / gameStart / view / prompt / promptCancelled / gameEvent / gameEnd / rematchPrompt / error
 */
import type { Server, Socket } from 'socket.io';
import { getViewForPlayer, type PlayerAction } from '@jiarenpai/shared';
import { RoomManager, type RoomHost, type RoomManagerOptions } from './rooms.js';

/** socket.id → { roomCode, playerId } 会话映射 */
interface Session {
  roomCode: string;
  playerId: string;
}

export function attachGateway(io: Server, options: RoomManagerOptions = {}): RoomManager {
  const sessions = new Map<string, Session>(); // socketId → session

  const host: RoomHost = {
    emitPrompt(playerId, payload) {
      // 精确投递给该玩家的所有在线 socket（重连后新 socket 也能收到后续 prompt）
      sendToPlayer(io, sessions, playerId, 'prompt', payload);
    },
    emitPromptCancelled(playerId, promptId) {
      sendToPlayer(io, sessions, playerId, 'promptCancelled', { promptId });
    },
    broadcastRoom(roomCode, event, payload) {
      io.to(roomCode).emit(event, payload);
    },
    broadcastGameEvent(roomCode, payload) {
      io.to(roomCode).emit('gameEvent', payload);
    },
    sendTo(_roomCode, playerId, event, payload) {
      sendToPlayer(io, sessions, playerId, event, payload);
    },
  };

  const manager = new RoomManager(host, options);

  io.on('connection', (socket: Socket) => {
    socket.emit('hello', { message: '欢迎来到家人牌', time: Date.now() });

    /** 建房 */
    socket.on('createRoom', (msg: { nickname?: string; maxPlayers?: number }, ack?: (r: unknown) => void) => {
      const nickname = sanitizeNickname(msg.nickname);
      if (!nickname) return ack?.({ error: '昵称不能为空' });
      const { room, playerId, token } = manager.createRoom(nickname, msg.maxPlayers ?? 10);
      const seat = room.seats.find((s) => s.playerId === playerId);
      if (seat) {
        seat.socketId = socket.id;
        seat.connected = true; // 建房即在线
        seat.disconnectedAt = null;
      }
      sessions.set(socket.id, { roomCode: room.roomCode, playerId });
      socket.join(room.roomCode);
      ack?.({ roomCode: room.roomCode, playerId, token });
      host.broadcastRoom(room.roomCode, 'roomUpdate', manager.roomSummary(room));
    });

    /** 加入房间 */
    socket.on('join', (msg: { roomCode?: string; nickname?: string }, ack?: (r: unknown) => void) => {
      const roomCode = (msg.roomCode ?? '').trim().toUpperCase();
      const nickname = sanitizeNickname(msg.nickname);
      if (!roomCode || !nickname) return ack?.({ error: '房间码或昵称无效' });
      const result = manager.joinRoom(roomCode, nickname);
      if ('error' in result) return ack?.({ error: result.error });
      const seat = result.room.seats.find((s) => s.playerId === result.playerId);
      if (seat) {
        seat.socketId = socket.id;
        seat.connected = true; // 加入即在线
        seat.disconnectedAt = null;
      }
      sessions.set(socket.id, { roomCode, playerId: result.playerId });
      socket.join(roomCode);
      ack?.({ roomCode, playerId: result.playerId, token: result.token });
      host.broadcastRoom(roomCode, 'roomUpdate', manager.roomSummary(result.room));
    });

    /** 退出房间（大厅阶段；房主退出=解散） */
    socket.on('leave', (_msg: unknown, ack?: (r: unknown) => void) => {
      const s = sessions.get(socket.id);
      if (!s) return ack?.({});
      sessions.delete(socket.id);
      socket.leave(s.roomCode);
      const r = manager.leaveRoom(s.roomCode, s.playerId);
      ack?.(r);
      // 房间解散时全员（含发起者）收 roomDissolved；普通退出已广播 roomUpdate
      if (r.dissolved) host.broadcastRoom(s.roomCode, 'roomDissolved', { roomCode: s.roomCode });
    });

    /** 断线重连 */
    socket.on('reconnect', (msg: { roomCode?: string; token?: string }, ack?: (r: unknown) => void) => {
      const roomCode = (msg.roomCode ?? '').trim().toUpperCase();
      const token = (msg.token ?? '').trim();
      const result = manager.reconnect(roomCode, token, socket.id);
      if ('error' in result) return ack?.({ error: result.error });
      const prev = sessions.get(socket.id);
      if (prev) socket.leave(prev.roomCode);
      // 同一玩家的旧连接（刷新前的 socket，其 disconnect 事件可能还没到）先摘掉会话，
      // 否则 sendToPlayer 可能把补发提示投到已失效的旧 socket 上
      for (const [sid, s] of [...sessions]) {
        if (sid !== socket.id && s.playerId === result.seat.playerId && s.roomCode === roomCode) sessions.delete(sid);
      }
      sessions.set(socket.id, { roomCode, playerId: result.seat.playerId });
      socket.join(roomCode);
      ack?.({
        roomCode,
        playerId: result.seat.playerId,
        room: manager.roomSummary(result.room),
        view: result.room.state ? getViewForPlayer(result.room.state, result.seat.playerId) : null,
        // 刷新发生在结算后：随 ack 恢复结算屏（否则客户端只有 room 没有 gameEnd，无法渲染）
        gameEnd: manager.getGameEndSummary(roomCode),
      });
      // 断线期间轮到此玩家的提示已随旧 socket 丢失 → 补发（多步链按序全补，客户端显示最新）
      manager.resendPendingPrompt(roomCode, result.seat.playerId);
    });

    /** 准备 */
    socket.on('ready', (msg: { ready?: boolean }, ack?: (r: unknown) => void) => {
      const s = sessions.get(socket.id);
      if (!s) return ack?.({ error: '未加入房间' });
      const r = manager.setReady(s.roomCode, s.playerId, msg.ready !== false);
      ack?.(r);
    });

    /** 房主开局 */
    socket.on('start', (msg: { config?: Record<string, unknown> }, ack?: (r: unknown) => void) => {
      const s = sessions.get(socket.id);
      if (!s) return ack?.({ error: '未加入房间' });
      const cfg: { responseTimeoutMs?: number; playPhaseTimeoutMs?: number | null; maxTurns?: number } = {};
      if (typeof msg.config?.responseTimeoutMs === 'number') cfg.responseTimeoutMs = msg.config.responseTimeoutMs;
      if (msg.config && 'playPhaseTimeoutMs' in msg.config) {
        cfg.playPhaseTimeoutMs = msg.config.playPhaseTimeoutMs as number | null;
      }
      if (typeof msg.config?.maxTurns === 'number') cfg.maxTurns = msg.config.maxTurns;
      manager
        .startGame(s.roomCode, s.playerId, cfg)
        .then((r) => ack?.(r))
        .catch((e) => ack?.({ error: String(e) }));
    });

    /** 玩家动作（对局中的一切输入） */
    socket.on('action', (msg: { promptId?: string; action?: PlayerAction }, ack?: (r: unknown) => void) => {
      const s = sessions.get(socket.id);
      if (!s) return ack?.({ error: '未加入房间' });
      if (!msg.promptId || !msg.action) return ack?.({ error: '缺少 promptId 或 action' });
      const ok = manager.submitAction(s.roomCode, s.playerId, msg.promptId, msg.action);
      ack?.(ok ? {} : { error: '提示不存在或已超时' });
    });

    /** 再来一局：房主发起；所有人（含房主）确认 */
    socket.on('rematch', (payload: unknown, ack?: (r: unknown) => void) => {
      // 兼容不带 payload 的调用（socket.io 把首参当 payload）
      if (typeof payload === 'function' && !ack) ack = payload as (r: unknown) => void;
      const s = sessions.get(socket.id);
      if (!s) return ack?.({ error: '未加入房间' });
      const room = manager.getRoom(s.roomCode);
      if (!room) return ack?.({ error: '房间不存在' });
      // 房主且尚未发起 → 发起；否则视为确认
      if (room.hostPlayerId === s.playerId && !room.rematchRequestedBy) {
        const r = manager.requestRematch(s.roomCode, s.playerId);
        if (r.error) return ack?.(r);
        // 房主发起即确认自己
        manager
          .confirmRematch(s.roomCode, s.playerId)
          .then((c) => ack?.(c))
          .catch((e) => ack?.({ error: String(e) }));
        return;
      }
      manager
        .confirmRematch(s.roomCode, s.playerId)
        .then((r) => ack?.(r))
        .catch((e) => ack?.({ error: String(e) }));
    });

    socket.on('disconnect', () => {
      sessions.delete(socket.id);
      manager.markDisconnected(socket.id, collectStaleSocketIds(socket.id, sessions));
    });
  });

  // 周期清理断线座位（每分钟）
  const sweeper = setInterval(() => manager.sweepDisconnected(), 60_000);
  sweeper.unref?.();
  // 房间级看门狗（15s 巡检；90s 无任何状态变化则强制推进/判平）
  const watchdog = setInterval(() => manager.checkWatchdog(), 15_000);
  watchdog.unref?.();

  return manager;
}

/** 昵称清洗：去空白、限长 12 */
function sanitizeNickname(nickname: string | undefined): string | null {
  const n = (nickname ?? '').trim().slice(0, 12);
  return n.length > 0 ? n : null;
}

/**
 * 收集"被重连取代的旧 socket.id"：
 * 断开的 socketId 若与某座位的当前 socketId 不同，且该座位已有更新的连接，则它属于过期连接。
 * 实现：查所有房间里 socketId 对应的座位——若座位 socketId !== 断开的 id，说明座位已被重连更新，断开的是旧连接。
 */
function collectStaleSocketIds(disconnectedId: string, sessions: Map<string, { roomCode: string; playerId: string }>): Set<string> {
  const stale = new Set<string>();
  void sessions;
  // markDisconnected 内部按座位 socketId 精确匹配；若断开的 id 已不是任何座位的当前 socketId，markDisconnected 自然找不到座位（无害）。
  // 真正要防的是"座位 socketId 仍指向旧 id"的场景 —— 那只在重连未发生时出现，属于真实断线。此处预留扩展点。
  void disconnectedId;
  return stale;
}

/** 按 playerId 找 socket 并精确发送（同一玩家的所有在线 socket 都发，刷新竞态下旧连接可能尚未断开） */
function sendToPlayer(io: Server, sessions: Map<string, Session>, playerId: string, event: string, payload: unknown): void {
  for (const [socketId, s] of sessions) {
    if (s.playerId === playerId) io.to(socketId).emit(event, payload);
  }
}
