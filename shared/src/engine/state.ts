/**
 * 对局状态与玩家顺序/距离助手。
 */
import type { IGameConfig, IGameState, IPlayer } from '../data/Interfaces';
import { createShuffledIdentityPool } from '../data/IdentityData';
import type { Rng } from './rng';

export interface PlayerInit {
  playerId: string;
  playerName: string;
}

/** 创建初始对局状态（含身份分配，未选角色、未发牌） */
export function createInitialGameState(
  config: IGameConfig,
  players: PlayerInit[],
  rng: Rng,
): IGameState {
  const identities = createShuffledIdentityPool(players.length, () => rng.next());
  const state: IGameState = {
    gameId: `g_${Date.now().toString(36)}`,
    players: players.map((p, i) => ({
      playerId: p.playerId,
      playerName: p.playerName,
      seat: i,
      identity: identities[i] as IGameState['players'][number]['identity'],
      character: null,
      hpCurrent: 0,
      hpMax: 0,
      alive: true,
      isLord: (identities[i] as IGameState['players'][number]['identity']).isLord,
      handCards: [],
      equipmentCards: [],
      judgeCards: [],
      kills: 0,
      shaUsedCount: 0,
      unlimitedSha: false,
      skipPlayPhase: false,
      skipDrawPhase: false,
      skipDiscardPhase: false,
      damageDealtThisTurn: false,
      jinangPlayedThisTurn: false,
      isAI: false,
      characterVisible: (identities[i] as IGameState['players'][number]['identity']).isLord,
      identityVisible: (identities[i] as IGameState['players'][number]['identity']).isLord,
    })),
    deckCards: [],
    discardCards: [],
    currentPlayerId: null,
    currentTurnPhase: 'prepare',
    turnNumber: 0,
    gameStarted: false,
    gameEnded: false,
    winnerCamp: null,
    winnerDescription: '',
    logs: [],
  };
  return state;
}

/** 按 playerId 取玩家 */
export function getPlayer(state: IGameState, playerId: string): IPlayer {
  const p = state.players.find((x) => x.playerId === playerId);
  if (!p) throw new Error(`玩家不存在: ${playerId}`);
  return p;
}

/** 存活玩家（按座位序） */
export function alivePlayers(state: IGameState): IPlayer[] {
  return state.players.filter((p) => p.alive);
}

/** 当前玩家（无则 undefined） */
export function currentPlayer(state: IGameState): IPlayer | undefined {
  return state.currentPlayerId ? getPlayer(state, state.currentPlayerId) : undefined;
}

/** 从某玩家起、按逆时针（座位增序）的存活玩家序列，可选排除若干 */
export function ccwOrder(state: IGameState, fromPlayerId: string, exclude: readonly string[] = []): IPlayer[] {
  const alive = alivePlayers(state).sort((a, b) => a.seat - b.seat);
  const startIdx = alive.findIndex((p) => p.playerId === fromPlayerId);
  const rotated = startIdx >= 0 ? [...alive.slice(startIdx), ...alive.slice(0, startIdx)] : alive;
  return rotated.filter((p) => !exclude.includes(p.playerId));
}

/** 某玩家的下一名存活玩家（逆时针） */
export function nextAlivePlayer(state: IGameState, playerId: string): string | null {
  const order = ccwOrder(state, playerId);
  // order[0] 是本人，取下一个
  const idx = order.findIndex((p) => p.playerId === playerId);
  if (idx < 0) return order[0]?.playerId ?? null;
  return order[(idx + 1) % order.length]?.playerId ?? null;
}

/**
 * 两名存活玩家之间的基础距离（座位环上的最短距离）。
 * 玩家自己到自己的距离为 0。
 */
export function baseDistance(state: IGameState, aId: string, bId: string): number {
  if (aId === bId) return 0;
  const alive = alivePlayers(state).sort((x, y) => x.seat - y.seat);
  const n = alive.length;
  if (n <= 1) return 0;
  const a = alive.findIndex((p) => p.playerId === aId);
  const b = alive.findIndex((p) => p.playerId === bId);
  if (a < 0 || b < 0) return Number.MAX_SAFE_INTEGER;
  const d = Math.abs(a - b);
  return Math.min(d, n - d);
}

/**
 * 攻击距离：from 到 to 的实际距离。
 * - 基础距离取存活玩家环；
 * - from 装备 -1马（进攻马）：距离 -1；
 * - to 装备 +1马（防御马）：距离 +1；
 * - 结果最小为 1。
 */
export function distanceBetween(state: IGameState, fromId: string, toId: string): number {
  let d = baseDistance(state, fromId, toId);
  if (d <= 0) return 0;
  const from = getPlayer(state, fromId);
  const to = getPlayer(state, toId);
  if (from.equipmentCards.some((c) => c.subType === 'offensive_horse')) d -= 1;
  if (to.equipmentCards.some((c) => c.subType === 'defensive_horse')) d += 1;
  return Math.max(1, d);
}

/** 攻击范围：武器射程，无武器为 1 */
export function attackRange(player: IPlayer): number {
  const weapon = player.equipmentCards.find((c) => c.subType === 'weapon');
  return weapon?.range ?? 1;
}

/** 某玩家能否攻击到目标（攻击范围 ≥ 实际距离） */
export function canReach(state: IGameState, fromId: string, toId: string): boolean {
  if (fromId === toId) return false;
  return attackRange(getPlayer(state, fromId)) >= distanceBetween(state, fromId, toId);
}

/** 回合阶段中文名 */
export function phaseLabel(phase: IGameState['currentTurnPhase']): string {
  const labels: Record<string, string> = {
    prepare: '准备阶段',
    judge: '判定阶段',
    draw: '摸牌阶段',
    play: '出牌阶段',
    discard: '弃牌阶段',
    end: '回合结束阶段',
  };
  return labels[phase] ?? phase;
}

/** 身份中文名 */
export function identityName(identityType: string): string {
  const names: Record<string, string> = { lord: '主公', loyalist: '忠臣', rebel: '反贼', spy: '内奸' };
  return names[identityType] ?? identityType;
}
