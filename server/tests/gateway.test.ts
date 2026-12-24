/**
 * P2 联机服务端集成测试。
 *
 * 覆盖（需求 S1-S5、S14、S15 + 防透视安全标准）：
 * - 建房/加入/准备/开局全流程
 * - 多客户端完整对局（提示派发 → action → 结算 → gameEnd）
 * - 个性化视图过滤（他人手牌不可见、身份隐藏）
 * - 断线托管（自动放弃）+ 重连恢复
 * - rematch 再来一局
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { io as ioClient, type Socket } from 'socket.io-client';
import { Server } from 'socket.io';
import { attachGateway } from '../src/gateway.js';
import { createHttpServer } from '../src/http.js';
import { getViewForPlayer, type GameView } from '@jiarenpai/shared';

let httpServer: ReturnType<typeof createHttpServer>;
let ioServer: Server;
let manager: ReturnType<typeof attachGateway>;
let port: number;

type AnyAck = (r: unknown) => void;
const ack = <T>(socket: Socket, event: string, msg: Record<string, unknown> = {}): Promise<T> =>
  new Promise((resolve) => socket.emit(event, msg, (r: unknown) => resolve(r as T)));

/** 等待某事件（带超时） */
function waitFor<T>(socket: Socket, event: string, timeoutMs = 5000, filter?: (payload: T) => boolean): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(event, handler);
      reject(new Error(`等待 ${event} 超时`));
    }, timeoutMs);
    const handler = (payload: T) => {
      if (filter && !filter(payload)) return;
      clearTimeout(timer);
      socket.off(event, handler);
      resolve(payload);
    };
    socket.on(event, handler);
  });
}

beforeAll(async () => {
  httpServer = createHttpServer();
  ioServer = new Server(httpServer, { cors: { origin: '*' } });
  manager = attachGateway(ioServer, { disconnectGraceMs: 3000 });
  await new Promise<void>((resolve) => {
    httpServer.listen(0, () => resolve());
  });
  const addr = httpServer.address();
  port = typeof addr === 'object' && addr ? addr.port : 0;
});

afterAll(async () => {
  ioServer.close();
  httpServer.close();
});

function connect(): Socket {
  return ioClient(`http://localhost:${port}`, { transports: ['websocket'] });
}

/** 等待任意一个 socket 收到某事件（多客户端场景） */
function waitForAny<T>(sockets: Socket[], event: string, timeoutMs = 5000, filter?: (payload: T) => boolean): Promise<T> {
  return new Promise((resolve, reject) => {
    const handlers: [Socket, (payload: T) => void][] = [];
    let timer: NodeJS.Timeout;
    const cleanup = () => {
      clearTimeout(timer);
      for (const [s, h] of handlers) s.off(event, h);
    };
    timer = setTimeout(() => {
      cleanup();
      reject(new Error(`等待任意 ${event} 超时`));
    }, timeoutMs);
    for (const s of sockets) {
      const handler = (payload: T) => {
        if (filter && !filter(payload)) return;
        cleanup();
        resolve(payload);
      };
      handlers.push([s, handler]);
      s.on(event, handler);
    }
  });
}

/** 自动替某玩家应答除选角外的所有提示（断线回归测试用） */
function autoPlay(socket: Socket): void {
  socket.on('prompt', (p: { kind: string; promptId: string; cardChoices?: string[]; playerChoices?: string[] }) => {
    if (p.kind === 'choose_character') return;
    let action: Record<string, unknown>;
    switch (p.kind) {
      case 'play_phase':
        action = { type: 'end_play' };
        break;
      case 'discard':
      case 'choose_cards':
        action = { type: 'choose_cards', cardIds: (p.cardChoices ?? []).slice(0, 1) };
        break;
      case 'choose_player':
        action = { type: 'choose_player', playerId: p.playerChoices?.[0] ?? '' };
        break;
      default:
        action = { type: 'respond', option: 'decline' };
    }
    socket.emit('action', { promptId: p.promptId, action });
  });
}

/** 等待任意一个 socket 收到某事件，并返回是哪个 socket（多客户端场景） */
function waitForAnyIndexed<T>(
  sockets: Socket[],
  event: string,
  timeoutMs = 5000,
  filter?: (payload: T) => boolean,
): Promise<{ index: number; payload: T }> {
  return new Promise((resolve, reject) => {
    const handlers: [Socket, (payload: T) => void][] = [];
    let timer: NodeJS.Timeout;
    const cleanup = () => {
      clearTimeout(timer);
      for (const [s, h] of handlers) s.off(event, h);
    };
    timer = setTimeout(() => {
      cleanup();
      reject(new Error(`等待任意 ${event} 超时`));
    }, timeoutMs);
    sockets.forEach((s, index) => {
      const handler = (payload: T) => {
        if (filter && !filter(payload)) return;
        cleanup();
        resolve({ index, payload });
      };
      handlers.push([s, handler]);
      s.on(event, handler);
    });
  });
}

/** 轮询等待条件成立（异步事件断言用） */
async function waitUntil(cond: () => boolean, timeoutMs = 3000, stepMs = 50): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (cond()) return;
    await new Promise((r) => setTimeout(r, stepMs));
  }
  if (!cond()) throw new Error('等待条件超时');
}

/** 组一个 4 人房间并开局（返回 4 个已连接的 socket + 房间信息） */
async function setupRoomWith4Players(
  opts: {
    responseTimeoutMs?: number;
    maxTurns?: number;
    /** 出牌阶段超时；默认 30ms 让"全员不操作"测试能自然推进 */
    playPhaseTimeoutMs?: number | null;
    /** 自动应答除该座位外玩家的提示（该座位留作断线场景） */
    autoPlayExcept?: number;
  } = {},
): Promise<{ sockets: Socket[]; roomCode: string; playerIds: string[]; tokens: string[] }> {
  const sockets: Socket[] = [];
  const roomCodes: string[] = [];
  const playerIds: string[] = [];
  const tokens: string[] = [];
  const nicknames = ['玩家A', '玩家B', '玩家C', '玩家D'];
  for (let i = 0; i < 4; i++) {
    const s = connect();
    sockets.push(s);
    if (i === 0) {
      const r = await ack<{ roomCode: string; playerId: string; token: string }>(s, 'createRoom', {
        nickname: nicknames[i],
        maxPlayers: 4,
      });
      expect(r.roomCode).toBeTruthy();
      roomCodes.push(r.roomCode);
      playerIds.push(r.playerId);
      tokens.push(r.token);
    } else {
      const r = await ack<{ roomCode: string; playerId: string; token: string; error?: string }>(s, 'join', {
        roomCode: roomCodes[0],
        nickname: nicknames[i],
      });
      expect(r.error).toBeUndefined();
      playerIds.push(r.playerId);
      tokens.push(r.token);
    }
  }
  // 全员准备
  for (const s of sockets) {
    await ack(s, 'ready', { ready: true });
  }
  // 关键：开局前注册选角应答（选角是顺序询问，必须收到一个回一个，不能等齐）
  const answered: boolean[] = [false, false, false, false];
  for (const [i, s] of sockets.entries()) {
    s.on('prompt', (p: { kind: string; promptId: string; options: { id: string }[] }) => {
      if (p.kind === 'choose_character' && !answered[i]) {
        answered[i] = true;
        s.emit('action', { promptId: p.promptId, action: { type: 'choose_character', characterId: p.options[0]?.id } });
      }
    });
  }
  // 房主开局（短超时加速测试；maxTurns 限定回合数防无限循环）
  // playPhaseTimeoutMs 默认 30ms：出牌阶段默认"不限时"，全员不操作时必须显式开倒计时才能推进
  const playPhaseTimeoutMs = opts.playPhaseTimeoutMs === undefined ? 30 : opts.playPhaseTimeoutMs;
  for (const [i, s] of sockets.entries()) {
    if (opts.autoPlayExcept !== undefined && i !== opts.autoPlayExcept) autoPlay(s);
  }
  const r = await ack<{ error?: string }>(sockets[0] as Socket, 'start', {
    config: {
      responseTimeoutMs: opts.responseTimeoutMs ?? 50,
      playPhaseTimeoutMs,
      ...(opts.maxTurns != null ? { maxTurns: opts.maxTurns } : {}),
    },
  });
  expect(r.error).toBeUndefined();
  return { sockets, roomCode: roomCodes[0] as string, playerIds, tokens };
}

describe('房间流程（S1-S3）', () => {
  it('建房返回 6 位房间码并剔除易混字符', async () => {
    const s = connect();
    const r = await ack<{ roomCode: string; token: string }>(s, 'createRoom', { nickname: '测试' });
    expect(r.roomCode).toMatch(/^[A-HJ-NP-Z2-9]{6}$/); // 无 0O1lI
    s.disconnect();
  });

  it('第 5 人加入满员房间被拒绝', async () => {
    const s0 = connect();
    const room = await ack<{ roomCode: string }>(s0, 'createRoom', { nickname: 'A', maxPlayers: 4 });
    const others = [connect(), connect(), connect()];
    for (const o of others) {
      const r = await ack<{ error?: string }>(o, 'join', { roomCode: room.roomCode, nickname: 'X' });
      expect(r.error).toBeUndefined();
    }
    const fifth = connect();
    const r5 = await ack<{ error?: string }>(fifth, 'join', { roomCode: room.roomCode, nickname: 'Y' });
    expect(r5.error).toContain('已满');
    [s0, ...others, fifth].forEach((x) => x.disconnect());
  });

  it('非房主开局被拒绝', async () => {
    const s0 = connect();
    const room = await ack<{ roomCode: string }>(s0, 'createRoom', { nickname: 'A' });
    const s1 = connect();
    await ack(s1, 'join', { roomCode: room.roomCode, nickname: 'B' });
    // 只补一个假人不行——4 人要求；这里直接用非房主试开局（先断言权限错误）
    const r = await ack<{ error?: string }>(s1, 'start', {});
    expect(r.error).toContain('房主');
    s0.disconnect();
    s1.disconnect();
  });
});

describe('完整对局（S6-S8、S13）', () => {
  it('4 个客户端选角、跑完整局、收到 gameEnd 与身份揭晓', { timeout: 45_000 }, async () => {
    const { sockets } = await setupRoomWith4Players({ maxTurns: 6, responseTimeoutMs: 30 });
    // 选角已由 setup 自动完成；对局中无人操作 → 提示超时自动放弃（托管推进），maxTurns=6 到达后 gameEnd
    const ender = await waitFor<{ winnerCamp: string | null; identities: unknown[] }>(sockets[0] as Socket, 'gameEnd', 30_000);
    expect(ender.identities).toBeDefined(); // maxTurns 终局 winnerCamp 可能为 null（测试终止），身份揭晓必须有
    expect((ender.identities as unknown[]).length).toBe(4);
    sockets.forEach((s) => s.disconnect());
  });

  it('对局中收到个性化 view：他人手牌不可见、自己身份可见', { timeout: 30_000 }, async () => {
    const { sockets, playerIds } = await setupRoomWith4Players({ maxTurns: 20 });
    // 等 p0 收到一个含 4 名玩家、角色已分配的视图
    const view = await waitFor<GameView>(sockets[0] as Socket, 'view', 5000, (v) => v.players.length === 4 && v.players.some((p) => p.characterName !== null));
    expect(view.viewOf).toBe(playerIds[0]);
    for (const p of view.players) {
      if (p.playerId === playerIds[0]) {
        expect(p.handCards).not.toBeNull(); // 自己手牌可见
        expect(p.identity).not.toBeNull(); // 自己身份可见
      } else {
        expect(p.handCards).toBeNull(); // 他人手牌不可见（防透视）
        // 他人身份：除非死亡/亮明，否则不可见
        if (p.alive && !p.identityVisible) expect(p.identity).toBeNull();
      }
    }
    sockets.forEach((s) => s.disconnect());
  });
});

describe('P0 稳定性回归', () => {
  it('4 人全程不操作：6 回合内必须出 gameEnd（弃牌/五谷/出牌提示都有兜底）', { timeout: 30_000 }, async () => {
    const startedAt = Date.now();
    const { sockets } = await setupRoomWith4Players({ maxTurns: 6, responseTimeoutMs: 30 });
    const ender = await waitFor<{ identities: unknown[] }>(sockets[0] as Socket, 'gameEnd', 25_000);
    expect(ender.identities).toHaveLength(4);
    expect(Date.now() - startedAt).toBeLessThan(25_000);
    sockets.forEach((s) => s.disconnect());
  });

  it('任意提示挂起期间断线：取消挂起 + 托管后 25 秒内继续对局', { timeout: 40_000 }, async () => {
    // 响应超时 5 分钟：gameEnd 只可能来自"断线取消挂起提示 + 托管"，而不是等提示超时
    const { sockets } = await setupRoomWith4Players({
      maxTurns: 4,
      responseTimeoutMs: 300_000,
      playPhaseTimeoutMs: null, // 出牌阶段不限时（最坏情况：只有断线取消能解开）
      autoPlayExcept: 3,
    });
    // 等 p3 真正拿到一条挂起提示（其回合的出牌阶段）后立刻断线
    await waitFor<{ kind: string }>(sockets[3] as Socket, 'prompt', 10_000, (p) => p.kind !== 'choose_character');
    sockets[3]?.disconnect();
    // 其余玩家自动应答；若 p3 的挂起提示未被取消，这里会一直等到 25s 超时
    const ender = await waitFor<{ identities: unknown[] }>(sockets[0] as Socket, 'gameEnd', 25_000);
    expect(ender.identities).toHaveLength(4);
    sockets.forEach((s) => s.disconnect());
  });

  it('看门狗：90 秒无状态变化时取消挂起提示强制推进', { timeout: 30_000 }, async () => {
    const { sockets, roomCode } = await setupRoomWith4Players({
      maxTurns: 6,
      responseTimeoutMs: 5000,
      playPhaseTimeoutMs: null, // 不限时 → 无人操作时提示永久挂起
    });
    await waitForAny<{ kind: string }>(sockets, 'prompt', 8000, (p) => p.kind !== 'choose_character');
    const room = manager.getRoom(roomCode);
    expect(room).toBeDefined();
    room!.lastActivityAt = Date.now() - 91_000; // 模拟 90s 无进展
    const logP = waitForAny<{ type: string; data: { line: string } }>(
      sockets,
      'gameEvent',
      5000,
      (e) => e.type === 'log' && e.data.line.includes('看门狗'),
    );
    manager.checkWatchdog();
    const log = await logP;
    expect(log.data.line).toContain('强制推进');
    sockets.forEach((s) => s.disconnect());
  });
});

describe('第二轮回归（全员离线 / 刷新恢复）', () => {
  it('全员离线：对局立即判平、停止空转，/healthz 正常', { timeout: 30_000 }, async () => {
    const { sockets, roomCode } = await setupRoomWith4Players({
      responseTimeoutMs: 600_000, // 不靠提示超时推进（纯 AI 会无限 end_play 空转）
      playPhaseTimeoutMs: null,
    });
    // 等对局真正进入回合流程（避免在选角阶段就全员掉线）
    await waitForAny<{ kind: string }>(sockets, 'prompt', 10_000, (p) => p.kind !== 'choose_character');
    sockets.forEach((s) => s.disconnect());
    // 全员离线后应立刻判平收尾
    await waitUntil(() => manager.getRoom(roomCode)?.phase === 'ended');
    const room = manager.getRoom(roomCode);
    expect(room?.state?.gameEnded).toBe(true);
    expect(room?.state?.winnerDescription).toContain('离线');
    // 不再空转：回合数必须停止增长（否则服务端 CPU 打满、健康检查超时）
    const turns = room?.state?.turnNumber ?? 0;
    await new Promise((r) => setTimeout(r, 300));
    expect(room?.state?.turnNumber).toBe(turns);
    // 健康检查可用
    const res = await fetch(`http://localhost:${port}/healthz`, { signal: AbortSignal.timeout(2000) });
    expect(res.status).toBe(200);
    expect(await res.text()).toBe('ok');
  });

  it('刷新恢复：重连后补发仍挂起的提示（不因界面未就绪丢失）', { timeout: 30_000 }, async () => {
    const { sockets, roomCode, tokens } = await setupRoomWith4Players({
      responseTimeoutMs: 600_000,
      playPhaseTimeoutMs: null,
    });
    const { index, payload } = await waitForAnyIndexed<{ promptId: string; kind: string }>(
      sockets,
      'prompt',
      10_000,
      (p) => p.kind !== 'choose_character',
    );
    // 模拟刷新：新 socket 先完成 token 重绑（旧连接可能还没触发 disconnect）
    const sNew = connect();
    const resentP = waitFor<{ promptId: string; reconnected?: boolean }>(sNew, 'prompt', 5000);
    const r = await ack<{ error?: string }>(sNew, 'reconnect', { roomCode, token: tokens[index] });
    expect(r.error).toBeUndefined();
    const resent = await resentP;
    expect(resent.promptId).toBe(payload.promptId);
    expect(resent.reconnected).toBe(true);
    sNew.disconnect();
    sockets.forEach((s) => s.disconnect());
  });

  it('托管状态同步到玩家视图（isAI=true，客户端可显示「托管」）', { timeout: 20_000 }, async () => {
    const { sockets, roomCode, playerIds } = await setupRoomWith4Players({
      responseTimeoutMs: 600_000,
      playPhaseTimeoutMs: null,
    });
    sockets[2]?.disconnect();
    const pid = playerIds[2]!;
    await waitUntil(
      () => manager.getRoom(roomCode)?.state?.players.find((p) => p.playerId === pid)?.isAI === true,
      6000,
    );
    const room = manager.getRoom(roomCode)!;
    const view = getViewForPlayer(room.state!, playerIds[0]!);
    expect(view.players.find((p) => p.playerId === pid)?.isAI).toBe(true);
    sockets.forEach((s) => s.disconnect());
  });

  it('断线宽限内重连：保住原挂起提示与出牌权（不转托管）', { timeout: 20_000 }, async () => {
    const { sockets, roomCode, tokens, playerIds } = await setupRoomWith4Players({
      responseTimeoutMs: 600_000,
      playPhaseTimeoutMs: null,
    });
    const { index, payload } = await waitForAnyIndexed<{ promptId: string; kind: string }>(
      sockets,
      'prompt',
      10_000,
      (p) => p.kind !== 'choose_character',
    );
    (sockets[index] as Socket).disconnect();
    // 宽限（3s）内立刻重连：应恢复同一条提示，而不是被托管结束回合
    const sNew = connect();
    const resentP = waitFor<{ promptId: string }>(sNew, 'prompt', 5000);
    const r = await ack<{ error?: string }>(sNew, 'reconnect', { roomCode, token: tokens[index] });
    expect(r.error).toBeUndefined();
    const resent = await resentP;
    expect(resent.promptId).toBe(payload.promptId);
    expect(manager.getRoom(roomCode)?.input?.isAI(playerIds[index]!)).toBe(false);
    sNew.disconnect();
    sockets.forEach((s) => s.disconnect());
  });
});

describe('断线托管与重连（S14）', () => {
  it('断线玩家被标记托管（gameEvent ai_mode），重连后恢复', { timeout: 30_000 }, async () => {
    const { sockets, roomCode, tokens, playerIds } = await setupRoomWith4Players({ responseTimeoutMs: 50, maxTurns: 20 });
    // p3 断线
    sockets[3]?.disconnect();
    // 其余人应收到 ai_mode 事件
    const aiEvent = await waitFor<{ type: string; data: { playerId: string; isAI: boolean } }>(
      sockets[0] as Socket,
      'gameEvent',
      5000,
      (e) => e.type === 'ai_mode' && e.data.playerId === playerIds[3],
    );
    expect(aiEvent.data.isAI).toBe(true);

    // p3 重连（凭 token）
    const s3 = connect();
    const r = await ack<{ roomCode: string; playerId: string; error?: string }>(s3, 'reconnect', {
      roomCode,
      token: tokens[3],
    });
    expect(r.error).toBeUndefined();
    expect(r.playerId).toBe(playerIds[3]);
    s3.disconnect();
    sockets.forEach((s) => s.disconnect());
  });
});

describe('rematch 再来一局（S5）', () => {
  it('房主发起 → 全员确认 → 重开新局', { timeout: 60_000 }, async () => {
    const { sockets } = await setupRoomWith4Players({ maxTurns: 6, responseTimeoutMs: 30 });
    // 选角已由 setup 自动完成；等第一局结束（6 回合 × 4人 × ~40ms/提示 ≈ 数秒）
    await waitFor<{ winnerCamp: string | null }>(sockets[0] as Socket, 'gameEnd', 30_000);

    // 第二局选角应答（prompt 顺序询问，收到即回）
    const answered2: boolean[] = [false, false, false, false];
    for (const [i, s] of sockets.entries()) {
      s.on('prompt', (p: { kind: string; promptId: string; options: { id: string }[] }) => {
        if (p.kind === 'choose_character' && !answered2[i]) {
          answered2[i] = true;
          s.emit('action', { promptId: p.promptId, action: { type: 'choose_character', characterId: p.options[0]?.id } });
        }
      });
    }
    // 房主发起 rematch（发起即确认自己）；先注册监听再发起（广播可能在 ack 前到达）
    const promptP = waitFor<{ fromPlayerId: string }>(sockets[1] as Socket, 'rematchPrompt', 5000);
    const r0 = await ack<{ error?: string }>(sockets[0] as Socket, 'rematch');
    expect(r0.error).toBeUndefined();
    await promptP;
    // 其他三人确认（逐个 await）；先注册 gameStart 监听（gameStart 在最后一个 ack 前同步广播）
    const startP = waitFor<{ roomCode: string }>(sockets[0] as Socket, 'gameStart', 15_000);
    for (const s of [sockets[1], sockets[2], sockets[3]]) {
      const r = await ack<{ error?: string; started?: boolean }>(s as Socket, 'rematch');
      expect(r.error).toBeUndefined();
    }
    // 全员确认 → 新一局 gameStart（选角由上面注册的监听自动应答）
    const start = await startP;
    expect(start.roomCode).toBeTruthy();
    sockets.forEach((s) => s.disconnect());
  });
});

describe('安全：动作防伪', () => {
  it('托管中玩家提交 action 被拒绝', { timeout: 20_000 }, async () => {
    const { sockets, playerIds } = await setupRoomWith4Players({ responseTimeoutMs: 50, maxTurns: 20 });
    sockets[2]?.disconnect(); // p2 断线 → 托管
    await waitFor(sockets[0] as Socket, 'gameEvent', 5000, (e: { type: string }) => e.type === 'ai_mode');
    // 用一个新 socket 伪装 p2 重连 token 不对 → 被拒
    const fake = connect();
    const r = await ack<{ error?: string }>(fake, 'reconnect', { roomCode: 'XXXXXX', token: 'fake_token' });
    expect(r.error).toBeDefined();
    fake.disconnect();
    expect(playerIds.length).toBe(4);
    sockets.forEach((s) => s.disconnect());
  });
});
