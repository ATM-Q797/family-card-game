/**
 * 个性化视图（Personalized View）—— Anti-Cheat 核心。
 *
 * 服务端权威原则：客户端只能看到"自己该看到的"信息。
 * 每次状态变更后按玩家过滤生成视图快照全量推送（带单调递增 seq 防乱序），
 * 不做增量 diff（v1 状态量小，全量最简单可靠）。
 */
import type { ICard, IGameState, IPlayer } from '../data/Interfaces';
import type { IIdentity } from '../data/Interfaces';

/** 视图中的他人手牌展示（只有数量，无内容） */
export interface ViewPlayer {
  playerId: string;
  playerName: string;
  seat: number;
  isLord: boolean;
  isAI: boolean;
  alive: boolean;
  /** 角色名：本作规则角色全员公开 */
  characterName: string | null;
  /** 角色技能（全员公开，供 UI 显示） */
  characterSkills: { skillId: string; name: string; description: string }[] | null;
  hpMax: number;
  hpCurrent: number;
  handCount: number;
  /** 装备（公开信息） */
  equipment: { cardId: string; name: string; subType: string }[];
  /** 判定区延时锦囊数量（具体牌面公开可看名字） */
  judgeCards: { cardId: string; name: string }[];
  /** 手牌内容：仅视图所有者本人有，他人为 null */
  handCards: { cardId: string; name: string; suit: string; number: number; subType: string }[] | null;
  /** 身份：自己与已亮明者可见，否则 null */
  identity: string | null;
  identityVisible: boolean;
  shaUsedCount: number;
  unlimitedSha: boolean;
}

export interface GameView {
  seq: number;
  phase: string;
  turnNumber: number;
  currentPlayerId: string | null;
  /** 视图所属玩家 */
  viewOf: string;
  deckCount: number;
  discardCount: number;
  gameEnded: boolean;
  winnerCamp: string | null;
  winnerDescription: string | null;
  players: ViewPlayer[];
  /** 最近日志（尾部截取，供 UI 滚动展示） */
  recentLogs: string[];
  /** 最近进入弃牌堆的牌（打出/弃置的牌，中央展示区用；最新在末尾） */
  recentDiscards: { cardId: string; name: string; suit: string; number: number }[];
  /** 处理区亮出的牌（五谷丰登等，待玩家挑选；可点选） */
  processingCards: { cardId: string; name: string; suit: string; number: number }[];
}

let viewSeq = 0;

/** 判断某玩家对 viewOf 是否可见身份 */
function identityVisibleTo(p: IPlayer, viewOf: string): boolean {
  return p.identityVisible || p.playerId === viewOf || !p.alive;
}

/** 过滤单张手牌信息 */
function cardView(c: ICard) {
  return { cardId: c.cardId, name: c.name, suit: c.suit, number: c.number, subType: c.subType };
}

/** 为指定玩家生成当前游戏视图（他人手牌/身份被过滤） */
export function getViewForPlayer(state: IGameState, viewOf: string, logTail = 30): GameView {
  viewSeq += 1;
  const players: ViewPlayer[] = state.players.map((p) => {
    const visibleIdentity = identityVisibleTo(p, viewOf);
    const identity: IIdentity | undefined = p.identity;
    return {
      playerId: p.playerId,
      playerName: p.playerName,
      seat: p.seat,
      isLord: p.isLord,
      isAI: p.isAI,
      alive: p.alive,
      characterName: p.character?.name ?? null, // 角色全员公开（本作规则：隐藏的是身份，不是角色）
      characterSkills:
        p.character?.skills.map((s) => ({ skillId: s.skillId, name: s.name, description: s.description })) ?? null,
      hpMax: p.hpMax,
      hpCurrent: p.hpCurrent,
      handCount: p.handCards.length,
      equipment: p.equipmentCards.map((c) => ({ cardId: c.cardId, name: c.name, subType: c.subType })),
      judgeCards: p.judgeCards.map((c) => ({ cardId: c.cardId, name: c.name })),
      handCards: p.playerId === viewOf ? p.handCards.map(cardView) : null,
      identity: visibleIdentity ? (identity?.identityType ?? null) : null,
      identityVisible: p.identityVisible,
      shaUsedCount: p.shaUsedCount,
      unlimitedSha: p.unlimitedSha,
    };
  });
  return {
    seq: viewSeq,
    phase: state.currentTurnPhase,
    turnNumber: state.turnNumber,
    currentPlayerId: state.currentPlayerId,
    viewOf,
    deckCount: state.deckCards.length,
    // 处理区亮牌虽然放在 discardCards 容器里，但不算"已弃置"
    discardCount: state.discardCards.filter((c) => c.location !== 'processing').length,
    gameEnded: state.gameEnded,
    winnerCamp: state.winnerCamp,
    winnerDescription: state.winnerDescription,
    players,
    recentLogs: (state.logs.slice(-logTail) as (string | { text: string; visibleTo: string[] })[])
      .filter((l) => typeof l === 'string' || l.visibleTo.includes(viewOf))
      .map((l) => (typeof l === 'string' ? l : l.text)),
    // 最近 6 张进弃牌堆的牌（打出/弃置展示；处理区亮牌单独展示，避免切换提示后残留）
    recentDiscards: state.discardCards
      .filter((c) => c.location !== 'processing')
      .slice(-6)
      .map((c) => ({ cardId: c.cardId, name: c.name, suit: c.suit, number: c.number })),
    // 处理区（五谷丰登亮出的待选牌）
    processingCards: state.discardCards
      .filter((c) => c.location === 'processing')
      .map((c) => ({ cardId: c.cardId, name: c.name, suit: c.suit, number: c.number })),
  };
}
