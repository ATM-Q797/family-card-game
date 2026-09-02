/**
 * 家人牌 · 共享核心接口
 * 服务端持有完整状态；客户端只持有 getViewForPlayer 生成的个性化视图。
 */
import type {
  CampType,
  CardLocation,
  CardSubType,
  CardSuit,
  CardType,
  IdentityType,
  SkillPhase,
  SkillTriggerType,
  TurnPhase,
} from './Enums';

/** 身份牌 */
export interface IIdentity {
  identityType: IdentityType;
  name: string; // 主公 / 忠臣 / 反贼 / 内奸
  camp: CampType;
  isLord: boolean;
  description: string;
}

/** 技能（运行时实例） */
export interface ISkill {
  skillId: string;
  name: string;
  description: string;
  triggerType: SkillTriggerType;
  /** 触发时机，由引擎侧技能定义补充（数据源只有主动/被动） */
  triggerPhase?: SkillPhase;
  /** 本回合已触发次数（"每回合限一次"类技能用） */
  timesUsedThisTurn: number;
  /** 限定技（整个对局仅一次） */
  limited?: boolean;
  /** 是否已发动过限定技 */
  limitedUsed?: boolean;
}

/** 角色牌 */
export interface ICharacter {
  characterId: string;
  name: string;
  hpMax: number;
  note: string;
  gender: 'male' | 'female';
  /** 头像路径（客户端渲染用，web 层按 characterId 映射） */
  avatarPath?: string;
  skills: ISkill[];
}

/** 游戏牌（运行时实例，唯一标识一张实体牌） */
export interface ICard {
  cardId: string;
  name: string;
  cardType: CardType;
  subType: CardSubType;
  suit: CardSuit;
  number: number; // 1-13（A=1, J=11, Q=12, K=13）
  effectDesc: string;
  /** 武器攻击范围（仅 weapon） */
  range?: number;
  location: CardLocation;
  ownerPlayerId: string | null;
}

/** 玩家 */
export interface IPlayer {
  playerId: string;
  playerName: string;
  /** 座位号（0 起，逆时针行动） */
  seat: number;
  /** 身份（服务端真实持有；客户端 view 按可见性过滤） */
  identity: IIdentity;
  character: ICharacter | null;
  hpCurrent: number;
  hpMax: number;
  alive: boolean;
  isLord: boolean;
  handCards: ICard[];
  /** 装备区：weapon / armor / defensive_horse / offensive_horse 各至多 1 张 */
  equipmentCards: ICard[];
  /** 判定区（后放置的在前，先判定） */
  judgeCards: ICard[];
  /** 击杀数 */
  kills: number;
  /** 本回合已使用"杀"的次数 */
  shaUsedCount: number;
  /** 本回合杀无次数限制（诸葛连弩 / 技能突破） */
  unlimitedSha: boolean;
  /** 回合级：判定阶段（乐不思蜀）跳过出牌阶段 */
  skipPlayPhase: boolean;
  /** 回合级：判定阶段（兵粮寸断）跳过摸牌阶段 */
  skipDrawPhase: boolean;
  /** 回合级：跳过弃牌阶段（邱锦鲤·鸽子王） */
  skipDiscardPhase: boolean;
  /** 回合级：本回合是否造成过伤害（大橘·养生大师） */
  damageDealtThisTurn: boolean;
  /** 回合级：本回合是否使用过锦囊牌（邱锦鲤·鸽子王，技能牌=锦囊） */
  jinangPlayedThisTurn: boolean;
  /** 断线托管中 */
  isAI: boolean;
  /** 角色已自愿亮明（主公开局亮明；其他玩家可选择提前亮明） */
  characterVisible: boolean;
  /** 是否已亮明身份（主公开局亮明；死亡自动亮明） */
  identityVisible: boolean;
}

/** 对局状态（服务端权威） */
export interface IGameState {
  gameId: string;
  players: IPlayer[];
  deckCards: ICard[];
  discardCards: ICard[];
  currentPlayerId: string | null;
  currentTurnPhase: TurnPhase;
  turnNumber: number;
  gameStarted: boolean;
  gameEnded: boolean;
  winnerCamp: CampType | null;
  winnerDescription: string;
  /** 对局日志（服务端记录，随 view 广播） */
  /** 对局日志（含定向条目：{ text, visibleTo } 仅指定玩家可见；视图按玩家过滤） */
  logs: (string | { text: string; visibleTo: string[] })[];
}

/** 房间/对局配置 */
export interface IGameConfig {
  /** 参与人数（2-10） */
  playerCount: number;
  /** 响应类提示超时（毫秒，默认 20000） */
  responseTimeoutMs: number;
  /** 出牌阶段倒计时（毫秒，null=不限时，默认不限） */
  playPhaseTimeoutMs: number | null;
  /** 最大回合数（null=不限；测试/防死循环用） */
  maxTurns?: number;
  /** 角色已预选（跳过选角环节；测试/续局用） */
  charactersPreselected?: boolean;
}

/** 回合六阶段顺序 */
export const TURN_PHASES: readonly TurnPhase[] = ['prepare', 'judge', 'draw', 'play', 'discard', 'end'];
