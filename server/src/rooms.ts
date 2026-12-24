/**
 * 房间管理 —— 权威服务端的核心状态机。
 *
 * 生命周期（设计文档 §4.3）：
 * createRoom → join(4-10人) → ready → start → 身份分配 → 角色三选一(60s超时)
 * → 发4张初始手牌 → 引擎.run() → 胜利 → gameEnd → rematch（房主发起全员确认）
 *
 * 状态全部存内存（v1 可接受）；断线：座位保留5分钟，托管（自动放弃）。
 */
import {
  GameEngine,
  createFullDeck,
  createInitialGameState,
  createShuffledIdentityPool,
  getViewForPlayer,
  mulberry32,
  rngShuffle,
  type ActionRequest,
  type IGameConfig,
  type IGameState,
  type PlayerAction,
  type Rng,
} from '@jiarenpai/shared';
import { generateId, generateRoomCode } from '@jiarenpai/shared';
import { SocketInputProvider, type PromptEmitter } from './SocketInputProvider.js';

/** 房间内一个座位 */
export interface Seat {
  playerId: string;
  token: string;
  nickname: string;
  socketId: string | null;
  ready: boolean;
  connected: boolean;
  /** 断线时间（毫秒时间戳，用于 5 分钟踢出）；在线为 null */
  disconnectedAt: number | null;
}

export type RoomPhase = 'lobby' | 'starting' | 'playing' | 'ended';

/** 房主发起 rematch 的时间（全员确认窗口） */
const RECONNECT_GRACE_MS = 5 * 60 * 1000;
/** 刷新/普通断线转托管的宽限：期间重连可恢复原提示、保住出牌权 */
const DISCONNECT_GRACE_MS = 5_000;
const CHARACTER_SELECT_TIMEOUT_MS = 60_000;
/** 房间级看门狗：playing 阶段超过该时长无任何状态变化视为卡死 */
const WATCHDOG_IDLE_MS = 90_000;

/** RoomManager 可调参数（测试可缩短宽限以加快用例） */
export interface RoomManagerOptions {
  /** 普通断线转托管宽限（毫秒）；到期仍未重连才 setAI + 取消挂起提示 */
  disconnectGraceMs?: number;
}

export interface Room {
  roomCode: string;
  maxPlayers: number;
  phase: RoomPhase;
  hostPlayerId: string | null;
  seats: Seat[];
  config: IGameConfig;
  /** 引擎相关（playing 阶段） */
  state: IGameState | null;
  engine: GameEngine | null;
  input: SocketInputProvider | null;
  rng: Rng | null;
  /** 最近一次状态变化时间（看门狗判活） */
  lastActivityAt: number;
  /** rematch：房主发起后等待确认的玩家集合 */
  rematchRequestedBy: string | null;
  rematchConfirmed: Set<string>;
}

/** 网关需要宿主实现的回调（把房间事件推给客户端） */
export interface RoomHost extends PromptEmitter {
  /** 向房间全体广播 */
  broadcastRoom(roomCode: string, event: string, payload: unknown): void;
  /** 向房间全体广播 gameEvent（日志等） */
  broadcastGameEvent(roomCode: string, payload: unknown): void;
  /** 向指定玩家发消息 */
  sendTo(roomCode: string, playerId: string, event: string, payload: unknown): void;
}

export class RoomManager {
  private readonly rooms = new Map<string, Room>();
  /** 断线转托管的宽限计时器（key=`房间:玩家`） */
  private readonly graceTimers = new Map<string, NodeJS.Timeout>();
  private readonly disconnectGraceMs: number;

  constructor(private readonly host: RoomHost, options: RoomManagerOptions = {}) {
    this.disconnectGraceMs = options.disconnectGraceMs ?? DISCONNECT_GRACE_MS;
  }

  getRoom(roomCode: string): Room | undefined {
    return this.rooms.get(roomCode);
  }

  /** 找到玩家所在房间 */
  findRoomOf(playerId: string): Room | undefined {
    for (const room of this.rooms.values()) {
      if (room.seats.some((s) => s.playerId === playerId)) return room;
    }
    return undefined;
  }

  /** 建房 */
  createRoom(nickname: string, maxPlayers: number): { room: Room; playerId: string; token: string } {
    let roomCode = generateRoomCode();
    while (this.rooms.has(roomCode)) roomCode = generateRoomCode(); // 撞码重生成
    const playerId = generateId('p_');
    const token = generateId('t_');
    const room: Room = {
      roomCode,
      maxPlayers: Math.min(10, Math.max(4, maxPlayers)), // 决策 #8：4-10 人
      phase: 'lobby',
      hostPlayerId: playerId,
      seats: [
        {
          playerId,
          token,
          nickname,
          socketId: null,
          ready: false,
          connected: false,
          disconnectedAt: null,
        },
      ],
      config: {
        playerCount: 4,
        responseTimeoutMs: 20_000,
        playPhaseTimeoutMs: null,
      },
      state: null,
      engine: null,
      input: null,
      rng: null,
      lastActivityAt: Date.now(),
      rematchRequestedBy: null,
      rematchConfirmed: new Set(),
    };
    this.rooms.set(roomCode, room);
    return { room, playerId, token };
  }

  /** 加入房间 */
  joinRoom(roomCode: string, nickname: string): { room: Room; playerId: string; token: string } | { error: string } {
    const room = this.rooms.get(roomCode.toUpperCase());
    if (!room) return { error: '房间不存在' };
    if (room.phase !== 'lobby') return { error: '对局已开始，无法加入' };
    if (room.seats.length >= room.maxPlayers) return { error: '房间已满' };
    const playerId = generateId('p_');
    const token = generateId('t_');
    room.seats.push({
      playerId,
      token,
      nickname,
      socketId: null,
      ready: false,
      connected: false,
      disconnectedAt: null,
    });
    room.config.playerCount = room.seats.length;
    this.host.broadcastRoom(room.roomCode, 'roomUpdate', this.roomSummary(room));
    return { room, playerId, token };
  }

  /** 重连（凭 token 恢复座位） */
  reconnect(roomCode: string, token: string, socketId: string): { room: Room; seat: Seat } | { error: string } {
    const room = this.rooms.get(roomCode.toUpperCase());
    if (!room) return { error: '房间不存在' };
    const seat = room.seats.find((s) => s.token === token);
    if (!seat) return { error: '令牌无效' };
    seat.socketId = socketId;
    seat.connected = true;
    seat.disconnectedAt = null;
    // 宽限内重连：撤销转托管计时器，原挂起提示保持有效（gateway 随后补发）
    this.clearGraceTimer(room.roomCode, seat.playerId);
    room.lastActivityAt = Date.now(); // 玩家动作：看门狗重新计时
    this.setSeatAI(room, seat.playerId, false); // 恢复真人操作（并同步视图 isAI）
    this.host.broadcastRoom(room.roomCode, 'roomUpdate', this.roomSummary(room));
    return { room, seat };
  }

  /** 重连后重发该玩家当前挂起的提示（支持多步技能链：按挂起顺序全补发，客户端只显示最新一条） */
  resendPendingPrompt(roomCode: string, playerId: string): void {
    const room = this.rooms.get(roomCode.toUpperCase());
    if (!room?.input || !room.state) return;
    room.input.resendPendingTo(playerId, (payload) => {
      this.host.emitPrompt(playerId, payload);
    });
  }

  /** 退出房间（仅大厅阶段；房主退出则房间解散；开局后不可退出，走断线托管） */
  leaveRoom(roomCode: string, playerId: string): { error?: string; dissolved?: boolean } {
    const room = this.rooms.get(roomCode.toUpperCase());
    if (!room) return { error: '房间不存在' };
    if (room.phase !== 'lobby') return { error: '对局已开始，无法退出' };
    const idx = room.seats.findIndex((s) => s.playerId === playerId);
    if (idx < 0) return { error: '不在此房间' };
    room.seats.splice(idx, 1);
    room.config.playerCount = room.seats.length;
    if (room.seats.length === 0 || room.hostPlayerId === playerId) {
      this.rooms.delete(room.roomCode); // 房主退出 → 房间解散
      this.host.broadcastRoom(room.roomCode, 'roomDissolved', { roomCode: room.roomCode });
      return { dissolved: true };
    }
    this.host.broadcastRoom(room.roomCode, 'roomUpdate', this.roomSummary(room));
    return {};
  }

  /** 断线：标记托管，5 分钟宽限。staleSocketIds：已知被重连取代的旧 socket.id（避免误标离线） */
  markDisconnected(socketId: string, staleSocketIds: Set<string> = new Set()): void {
    if (staleSocketIds.has(socketId)) return; // 该 socket 已被重连的新连接取代
    for (const room of this.rooms.values()) {
      const seat = room.seats.find((s) => s.socketId === socketId);
      if (!seat) continue;
      seat.connected = false;
      seat.disconnectedAt = Date.now();
      if (room.phase === 'playing' && room.input) {
        // 普通断线先给短宽限：刷新页面通常几秒内重连，立即托管会直接丢掉出牌权。
        // 宽限到期仍未回来才 setAI + 取消挂起提示（保证断线不会永久卡死对局）。
        this.scheduleAiTakeover(room, seat.playerId);
      }
      this.host.broadcastRoom(room.roomCode, 'roomUpdate', this.roomSummary(room));
      // 最后一名在线玩家也掉线 → 立即判平收尾（否则纯 AI 会以最大速度空转，见方法注释）
      this.endIfAllOffline(room);
    }
  }

  /** 安排断线转托管（宽限到期才执行；重连会撤销） */
  private scheduleAiTakeover(room: Room, playerId: string): void {
    const key = `${room.roomCode}:${playerId}`;
    this.clearGraceTimer(room.roomCode, playerId);
    const timer = setTimeout(() => {
      this.graceTimers.delete(key);
      const r = this.rooms.get(room.roomCode);
      if (!r || r.phase !== 'playing' || !r.input) return;
      const seat = r.seats.find((s) => s.playerId === playerId);
      if (!seat || seat.connected) return; // 宽限内已重连
      // 宽限到期：转托管并取消该玩家挂起提示，保证对局在有限时间内继续
      this.setSeatAI(r, playerId, true);
      r.input.cancelAllOf(playerId);
      r.lastActivityAt = Date.now();
      this.host.broadcastGameEvent(r.roomCode, {
        type: 'ai_mode',
        data: { playerId, isAI: true },
      });
      this.host.broadcastRoom(r.roomCode, 'roomUpdate', this.roomSummary(r));
    }, this.disconnectGraceMs);
    timer.unref?.();
    this.graceTimers.set(key, timer);
  }

  /** 同步托管状态到 provider 与对局状态（视图 isAI 才能显示「托管」标记），并刷新视图 */
  private setSeatAI(room: Room, playerId: string, isAI: boolean): void {
    room.input?.setAI(playerId, isAI);
    const player = room.state?.players.find((p) => p.playerId === playerId);
    if (player) player.isAI = isAI;
    this.broadcastViews(room.roomCode);
  }

  /** 撤销某玩家的转托管宽限计时器 */
  private clearGraceTimer(roomCode: string, playerId: string): void {
    const key = `${roomCode}:${playerId}`;
    const timer = this.graceTimers.get(key);
    if (!timer) return;
    clearTimeout(timer);
    this.graceTimers.delete(key);
  }

  /** 撤销整房间的宽限计时器（结算/清理时调用） */
  private clearRoomGraceTimers(roomCode: string): void {
    const prefix = `${roomCode}:`;
    for (const [key, timer] of this.graceTimers) {
      if (!key.startsWith(prefix)) continue;
      clearTimeout(timer);
      this.graceTimers.delete(key);
    }
  }

  /**
   * 全员离线收尾。
   *
   * 托管 AI 在出牌阶段只会 end_play、不造成伤害，对局没有终止条件；继续跑会让
   * 引擎以微任务速度无限空转（事件循环被打满、/healthz 超时、新连接进不来）。
   * 选"判平"而不是"暂停"：暂停需要保留可恢复的引擎执行栈与计时器，恢复路径更复杂；
   * 判平后引擎从 await 中返回、run() 结束，房间由 sweepDisconnected 清理。
   */
  private endIfAllOffline(room: Room): void {
    if (room.phase !== 'playing' || !room.state || room.state.gameEnded) return;
    if (room.seats.some((s) => s.connected)) return;
    room.state.gameEnded = true;
    room.state.winnerCamp = null;
    room.state.winnerDescription = '全员离线，对局判平';
    room.phase = 'ended';
    this.clearRoomGraceTimers(room.roomCode);
    room.input?.cancelAll(); // 解开引擎当前 await，让 run() 尽快返回
    this.host.broadcastGameEvent(room.roomCode, {
      type: 'log',
      data: { line: room.state.winnerDescription, meta: { type: 'game_end' } },
    });
    this.broadcastGameEnd(room);
  }

  /** 周期清理：断线超 5 分钟的座位在对局中保持托管至结束；lobby 阶段直接移除 */
  sweepDisconnected(): void {
    const now = Date.now();
    for (const [code, room] of this.rooms) {
      if (room.phase === 'lobby') {
        const before = room.seats.length;
        room.seats = room.seats.filter((s) => s.connected || s.disconnectedAt === null || now - (s.disconnectedAt ?? 0) < RECONNECT_GRACE_MS);
        if (room.seats.length !== before) {
          if (room.hostPlayerId && !room.seats.some((s) => s.playerId === room.hostPlayerId)) {
            room.hostPlayerId = room.seats[0]?.playerId ?? null; // 房主转移
          }
          this.host.broadcastRoom(code, 'roomUpdate', this.roomSummary(room));
        }
      }
      // playing 阶段座位保留至对局结束（对局按托管继续）
      if (room.phase === 'ended' && room.seats.every((s) => !s.connected)) {
        this.clearRoomGraceTimers(code);
        this.rooms.delete(code); // 全员离开后清理
      }
    }
  }

  /** 准备/取消准备 */
  setReady(roomCode: string, playerId: string, ready: boolean): { error?: string } {
    const room = this.rooms.get(roomCode);
    if (!room || room.phase !== 'lobby') return { error: '房间不在准备阶段' };
    const seat = room.seats.find((s) => s.playerId === playerId);
    if (!seat) return { error: '你不在该房间' };
    seat.ready = ready;
    this.host.broadcastRoom(roomCode, 'roomUpdate', this.roomSummary(room));
    return {};
  }

  /** 房主开局 */
  startGame(
    roomCode: string,
    playerId: string,
    config?: Partial<IGameConfig>,
  ): Promise<{ error?: string }> {
    const room = this.rooms.get(roomCode);
    if (!room) return Promise.resolve({ error: '房间不存在' });
    if (room.hostPlayerId !== playerId) return Promise.resolve({ error: '只有房主能开局' });
    if (room.seats.length < 4) return Promise.resolve({ error: '人数不足 4 人（决策 #8：4-10 人开局）' });
    if (room.phase !== 'lobby') return Promise.resolve({ error: '对局已开始' });
    room.config = {
      playerCount: room.seats.length,
      responseTimeoutMs: config?.responseTimeoutMs ?? room.config.responseTimeoutMs,
      // 显式传 null 表示"不限时"，需与"未传（继承旧值）"区分
      playPhaseTimeoutMs:
        config && 'playPhaseTimeoutMs' in config
          ? (config.playPhaseTimeoutMs ?? null)
          : room.config.playPhaseTimeoutMs,
      // maxTurns 未显式指定时继承旧值（rematch 重开新局沿用第一局配置）
      ...(config?.maxTurns != null
        ? { maxTurns: config.maxTurns }
        : room.config.maxTurns != null
          ? { maxTurns: room.config.maxTurns }
          : {}),
    };
    room.phase = 'starting';
    room.lastActivityAt = Date.now(); // 新局：看门狗重新计时
    // 对局在后台跑（不阻塞 ack）；错误广播给房间并记录日志
    void this.runGame(room).catch((e: unknown) => {
      console.error(`[房间 ${room.roomCode}] 对局异常终止:`, e);
      room.phase = 'ended';
      this.host.broadcastRoom(room.roomCode, 'error', { code: 'game_crash', message: String(e) });
    });
    return Promise.resolve({});
  }

  /** 房主发起再来一局（决策 #9） */
  requestRematch(roomCode: string, playerId: string): { error?: string } {
    const room = this.rooms.get(roomCode);
    if (!room) return { error: '房间不存在' };
    if (room.phase !== 'ended') return { error: '对局尚未结束' };
    if (room.hostPlayerId !== playerId) return { error: '只有房主能发起再来一局' };
    room.rematchRequestedBy = playerId;
    room.rematchConfirmed = new Set([playerId]);
    this.host.broadcastRoom(roomCode, 'rematchPrompt', { fromPlayerId: playerId });
    return {};
  }

  /** 确认再来一局（全员确认后重开新局） */
  async confirmRematch(roomCode: string, playerId: string): Promise<{ error?: string; started?: boolean }> {
    const room = this.rooms.get(roomCode);
    if (!room) return { error: '房间不存在' };
    if (!room.rematchRequestedBy) return { error: '没有进行中的再来一局' };
    room.rematchConfirmed.add(playerId);
    if (room.rematchConfirmed.size >= room.seats.length) {
      // 全员确认 → 重开新局
      room.phase = 'lobby';
      room.rematchRequestedBy = null;
      room.rematchConfirmed.clear();
      for (const s of room.seats) s.ready = true;
      const r = await this.startGame(roomCode, room.hostPlayerId ?? playerId);
      return { ...r, started: !r.error };
    }
    return {};
  }

  /** 房间概要（lobby / roomUpdate 推送） */
  roomSummary(room: Room) {
    return {
      roomCode: room.roomCode,
      phase: room.phase,
      maxPlayers: room.maxPlayers,
      hostPlayerId: room.hostPlayerId,
      config: room.config,
      rematchRequestedBy: room.rematchRequestedBy,
      rematchConfirmed: [...room.rematchConfirmed],
      seats: room.seats.map((s) => ({
        playerId: s.playerId,
        nickname: s.nickname,
        ready: s.ready,
        connected: s.connected,
        isHost: s.playerId === room.hostPlayerId,
      })),
    };
  }

  // ─────────────────────────── 对局主流程 ───────────────────────────

  /** 跑一整局（选角 → 发牌 → 引擎 → 结算）；不阻塞 socket 事件循环之外的逻辑 */
  private async runGame(room: Room): Promise<void> {
    const rng = mulberry32((Math.random() * 0xffffffff) >>> 0); // 服务端真随机种子（日志可复现）
    const input = new SocketInputProvider(this.host as PromptEmitter, {
      responseTimeoutMs: room.config.responseTimeoutMs,
      onAnnounce: (text, meta) => this.onEngineLog(room.roomCode, text, meta),
    });
    const state = createInitialGameState(room.config, room.seats.map((s) => ({ playerId: s.playerId, playerName: s.nickname })), rng);
    // 身份分配（洗乱后按座位发）
    const identities = createShuffledIdentityPool(room.seats.length, () => rng.next());
    state.players.forEach((p, i) => {
      const ident = identities[i];
      if (!ident) throw new Error('身份池不足');
      p.identity = ident;
      p.isLord = ident.isLord;
      p.identityVisible = ident.isLord;
      p.characterVisible = ident.isLord;
    });
    room.rng = rng;
    room.input = input;
    room.state = state;
    // 关键：初始化牌库（createInitialGameState 只有空牌堆，fromState 不洗牌——P4 联调发现的真 bug）
    state.deckCards = rngShuffle(rng, createFullDeck());
    state.gameStarted = true;
    room.phase = 'playing';
    room.lastActivityAt = Date.now(); // 看门狗起点
    room.engine = GameEngine.fromState({ input, rng, config: room.config }, state);
    this.host.broadcastRoom(room.roomCode, 'gameStart', {
      roomCode: room.roomCode,
      players: state.players.map((p) => p.playerId),
    });
    this.broadcastViews(room.roomCode); // 初始视图（身份/座位）

    // 开局瞬间已无人在线（刷新/断线恰好发生在 starting 阶段）：不启动引擎，直接判平
    if (!room.seats.some((s) => s.connected)) {
      this.endIfAllOffline(room);
      return;
    }

    await room.engine.run();

    // 看门狗可能已判平并结算过（引擎悬挂在无法推进的等待上时），避免重复广播
    if (this.isRoomEnded(room)) return;
    room.phase = 'ended';
    this.broadcastGameEnd(room);
  }

  /** 是否已结算（抽成方法避免 TS 对 room.phase 赋值的窄化误报） */
  private isRoomEnded(room: Room): boolean {
    return room.phase === 'ended';
  }

  /** 结算广播（引擎自然结束 / 看门狗判平共用） */
  private broadcastGameEnd(room: Room): void {
    this.clearRoomGraceTimers(room.roomCode);
    const summary = this.buildGameEndSummary(room);
    if (!summary) return;
    this.host.broadcastRoom(room.roomCode, 'gameEnd', summary);
    this.host.broadcastRoom(room.roomCode, 'roomUpdate', this.roomSummary(room));
  }

  /** 结算摘要（广播 / 刷新后重连恢复结算屏复用） */
  private buildGameEndSummary(room: Room) {
    const state = room.state;
    if (!state) return null;
    return {
      winnerCamp: state.winnerCamp,
      winnerDescription: state.winnerDescription,
      identities: state.players.map((p) => ({
        playerId: p.playerId,
        playerName: p.playerName,
        identity: p.identity?.identityType ?? null,
        character: p.character?.name ?? null,
        alive: p.alive,
      })),
    };
  }

  /** 已结束对局的结算摘要（重连时随 ack 下发；未结束为 null） */
  getGameEndSummary(roomCode: string) {
    const room = this.rooms.get(roomCode.toUpperCase());
    if (!room?.state?.gameEnded) return null;
    return this.buildGameEndSummary(room);
  }

  /** 选角阶段由引擎自行处理（characterSelection）；此处仅暴露给 gateway 校验 action */
  getPendingRequest(roomCode: string, playerId: string, promptId: string): ActionRequest | null {
    // SocketInputProvider 内部管理挂起请求；gateway 只需转发给 submit
    void roomCode;
    void playerId;
    void promptId;
    return null;
  }

  /** 玩家 action 转发 */
  submitAction(roomCode: string, playerId: string, promptId: string, action: PlayerAction): boolean {
    const room = this.rooms.get(roomCode);
    if (!room?.input) return false;
    const seat = room.seats.find((s) => s.playerId === playerId);
    if (!seat) return false;
    if (room.input.isAI(playerId)) return false; // 托管中不接受输入
    const ok = room.input.submit(promptId, action);
    if (ok) room.lastActivityAt = Date.now(); // 玩家动作：看门狗重新计时
    return ok;
  }

  /** 推送个性化视图（每次引擎事件后调用） */
  broadcastViews(roomCode: string): void {
    const room = this.rooms.get(roomCode);
    if (!room?.state) return;
    for (const seat of room.seats) {
      const view = getViewForPlayer(room.state, seat.playerId);
      this.host.sendTo(roomCode, seat.playerId, 'view', view);
    }
  }

  /** 引擎日志 → gameEvent 广播 + 视图刷新 */
  onEngineLog(roomCode: string, line: string, meta?: Record<string, unknown>): void {
    // 注意：这里不能刷新 lastActivityAt —— 纯 AI 空转时每回合都在写日志，
    // 用日志判活会让看门狗永远认为对局"有进展"。判活只认玩家动作/连接变化。
    const visibleTo = meta?.visibleTo as string[] | undefined;
    if (visibleTo && visibleTo.length > 0) {
      // 定向日志：仅发给可见玩家（猜色结果等私密信息不进公共频道）
      for (const pid of visibleTo) this.host.sendTo(roomCode, pid, 'gameEvent', { type: 'log', data: { line, meta } });
      return;
    }
    this.host.broadcastGameEvent(roomCode, { type: 'log', data: { line, meta } });
    this.broadcastViews(roomCode);
  }

  /**
   * 房间级看门狗：playing 阶段 90s 无任何状态变化 → 取消挂起提示按默认动作强制推进；
   * 若根本没有挂起提示（引擎已不在等待输入）则判平结算，防止整局永久冻结。
   */
  checkWatchdog(now = Date.now()): void {
    for (const room of this.rooms.values()) {
      if (room.phase !== 'playing' || !room.input || !room.state || room.state.gameEnded) continue;
      if (now - room.lastActivityAt < WATCHDOG_IDLE_MS) continue;
      const cancelled = room.input.cancelAll();
      room.lastActivityAt = now;
      if (cancelled > 0) {
        this.host.broadcastGameEvent(room.roomCode, {
          type: 'log',
          data: { line: `看门狗：${Math.round(WATCHDOG_IDLE_MS / 1000)}s 无进展，已强制推进 ${cancelled} 条挂起操作` },
        });
        this.broadcastViews(room.roomCode);
        continue;
      }
      // 无挂起提示却仍卡住：引擎无法再推进，判平结束
      room.state.gameEnded = true;
      room.state.winnerCamp = null;
      room.state.winnerDescription = '看门狗判平：对局长时间无任何进展';
      room.phase = 'ended';
      this.host.broadcastGameEvent(room.roomCode, { type: 'log', data: { line: room.state.winnerDescription, meta: { type: 'game_end' } } });
      this.broadcastGameEnd(room);
    }
  }
}
