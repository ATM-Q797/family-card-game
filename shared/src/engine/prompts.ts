/**
 * 异步提示系统（Prompt System）—— 引擎的心脏。
 *
 * 三国杀类规则的核心复杂度在嵌套响应链：杀 → 出闪 → 八卦阵判定 → 无懈可击 →
 * 对无懈再打无懈 → 濒死 → 逆时针桃救援。引擎通过 async/await 挂起等待输入，
 * 服务端注入 SocketInputProvider（带 20s 超时），测试注入 ScriptedInputProvider。
 */
import type { CardSubType } from '../data/Enums';

/** 玩家动作（引擎等待的输入；由 InputProvider 提供） */
export type PlayerAction =
  | {
      type: 'play_card';
      cardId: string;
      /** 附加用掉的牌（丈八蛇矛用 2 张手牌当杀） */
      extraCardIds?: string[];
      targets: string[];
      /** 当作某子类型使用（小彩彩·真性情 / 丈八蛇矛） */
      asSubType?: CardSubType;
    }
  | { type: 'end_play' }
  | { type: 'respond'; option: string; /** 兜底来源：超时 / 托管（日志文案区分用） */ reason?: 'timeout' | 'managed' }
  | { type: 'choose_cards'; cardIds: string[] }
  | { type: 'choose_player'; playerId: string }
  | { type: 'choose_character'; characterId: string }
  | { type: 'use_skill'; skillId: string; targets?: string[]; cardIds?: string[] };

/** 提示选项（respond 类） */
export interface PromptOption {
  id: string;
  text: string;
  /** 选项附带的卡牌（如"打出这张桃"） */
  cardId?: string;
  /** 选项附带的玩家 */
  playerId?: string;
}

export type ActionRequestKind =
  | 'choose_character' // 角色三选一
  | 'play_phase' // 出牌阶段（开放请求，可连续行动）
  | 'respond_shan' // 被杀，是否出闪
  | 'play_tao' // 濒死，是否使用桃
  | 'play_wuxie' // 是否使用无懈可击
  | 'play_sha_response' // 南蛮入侵/决斗：打出杀
  | 'play_shan_response' // 万箭齐发：打出闪
  | 'choose_target' // 选择目标（顺手/过拆等选牌类）
  | 'choose_cards' // 选择若干张牌（弃牌/五谷丰登/过河拆桥等）
  | 'discard' // 弃牌阶段
  | 'choose_player' // 选择玩家（技能目标）
  | 'use_skill' // 技能确认/发动选择
  | 'skill_choice'; // 技能内部选择（如"摸1张牌或弃1张牌"）

/** 动作请求（引擎发给指定玩家的输入请求） */
export interface ActionRequest {
  requestId: string;
  playerId: string;
  kind: ActionRequestKind;
  /** 展示文本 */
  text: string;
  /** respond 类：合法选项（引擎校验） */
  options?: PromptOption[];
  /** choose_cards 类：可选的牌 cardId 列表 */
  cardChoices?: string[];
  /** choose_player 类：可选的玩家 playerId 列表 */
  playerChoices?: string[];
  /** play_phase 类：出牌阶段开放请求（true 表示可持续行动直到 end_play） */
  openPlay?: boolean;
  /** 超时毫秒；undefined=沿用房间响应超时，null=不限时（仅出牌阶段） */
  deadlineMs?: number | null;
  /** 超时默认行为：放弃 / 结束出牌 / 无（'none' 不装计时器，须由断线托管或看门狗兜底） */
  onTimeout?: 'decline' | 'end_turn' | 'none';
  /** 附加上下文（客户端展示用） */
  meta?: Record<string, unknown>;
}

/** 输入提供者（双端实现：服务端 socket / 测试脚本） */
export interface InputProvider {
  /** 请求一个动作；返回该玩家的下一动作。同一玩家可能有多个并发挂起请求（如出牌阶段中又被问桃），提供方须按序交付 */
  request(req: ActionRequest): Promise<PlayerAction>;
  /** 广播事件（日志/动画提示），非阻塞 */
  announce(text: string, meta?: Record<string, unknown>): void;
}

let requestSeq = 0;
/** 生成自增 requestId（测试/日志定位用） */
export function nextRequestId(): string {
  requestSeq += 1;
  return `req_${requestSeq}`;
}

/** 通用"放弃"选项 */
export const DECLINE_OPTION: PromptOption = { id: 'decline', text: '放弃' };
