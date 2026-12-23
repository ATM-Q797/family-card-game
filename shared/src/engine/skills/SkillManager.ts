/**
 * 技能系统框架。
 *
 * 引擎在规则关键点调用 SkillManager 的钩子；SkillManager 扫描全场玩家的技能，
 * 按触发点 + canTrigger 收集可发动技能，被动技能自动执行、主动技能请求玩家确认。
 * 技能实现注册在 SKILL_REGISTRY（skills.ts，P1 后续批次逐个补全）。
 */
import type { ICard, IGameState, IPlayer } from '../../data/Interfaces';
import type { SkillPhase, SkillTriggerType, TurnPhase } from '../../data/Enums';
import { nextRequestId, type ActionRequest, type PlayerAction } from '../prompts';

/** 伤害选项（标记伤害性质，供防具/技能判定） */
export interface DamageOptions {
  /** 是否"杀"造成的伤害 */
  isSha?: boolean;
  /** 是否基本牌造成的伤害 */
  isBasic?: boolean;
  /** 是否锦囊造成的伤害 */
  isJinang?: boolean;
  /** 是否雷电伤害（闪电） */
  isLightning?: boolean;
  /** 是否普通攻击（杀/南蛮/万箭/决斗——区别于技能伤害；子琪·我只爱纸片人老婆针对"普通攻击"） */
  isNormalAttack?: boolean;
  /** 是否为黑色杀（仁王盾免疫） */
  isBlackSha?: boolean;
}

/** 伤害结算结果（技能/防具可修改） */
export interface DamageResult {
  amount: number;
  immune: boolean;
  reason?: string;
}

/** 引擎宿主：GameEngine 实现的技能交互门面（避免循环依赖） */
export interface EngineHost {
  readonly state: IGameState;
  /** 响应类提示超时（房间配置；技能内部请求沿用，避免硬编码超时拖慢对局） */
  readonly responseTimeoutMs: number;
  announce(text: string, meta?: Record<string, unknown>): void;
  drawCards(playerId: string, n: number): Promise<void>;
  dealDamage(sourceId: string | null, targetId: string, amount: number, opts?: DamageOptions): Promise<boolean>;
  heal(playerId: string, amount: number): void;
  /** 判定：翻牌堆顶 → 弃牌堆，返回判定牌 */
  judge(playerId: string, purpose: string): Promise<ICard | null>;
  request(req: ActionRequest): Promise<PlayerAction>;
  /** 弃置指定牌（移入弃牌堆） */
  discardCards(playerId: string, cardIds: string[]): void;
  moveCardToDiscard(card: ICard): void;
  /** 取一个随机元素（服务端注入 rng，可复现；技能内随机抽取用） */
  pickRandom<T>(arr: readonly T[]): T | undefined;
  /** 展示牌堆顶一张牌（不移入手牌；牌堆耗尽自动洗入弃牌堆，两堆皆空返回 null） */
  revealTopCard(): ICard | null;
  /** 从手牌使用一张牌（技能/回合末机制调用；skipWuxie 表示本次锦囊不可被无懈可击） */
  useCard(playerId: string, cardId: string, targets: string[], opts?: { skipWuxie?: boolean }): Promise<void>;
}

/** 技能触发上下文（host 由 SkillManager 注入） */
export interface SkillContext {
  /** 技能拥有者 */
  player: IPlayer;
  host?: EngineHost;
  /** 触发时所在回合阶段 */
  phase?: TurnPhase;
  /** use_card / become_target：相关卡牌 */
  card?: ICard;
  /** become_target / 使用卡牌：目标玩家 id 列表 */
  targets?: string[];
  /** 伤害相关 */
  sourceId?: string | null;
  targetId?: string;
  amount?: number;
  damageOpts?: DamageOptions;
  /** 可变伤害结果：技能可修改 amount / 置 immune（damage_modify 钩子专用） */
  result?: DamageResult;
  /** 判定结果 */
  judgeCard?: ICard;
  judgePurpose?: string;
  /** 死亡相关 */
  victimId?: string;
  killerId?: string;
  /** 可变标志：技能置 true 以取消当前效果（become_target / counter_card 钩子专用） */
  cancelled?: boolean;
}

/** 技能定义 */
export interface SkillDefinition {
  skillId: string;
  name: string;
  triggerType: SkillTriggerType;
  /** 阶段/场景触发点（与 hooks 对应；可多个） */
  phases: SkillPhase[];
  canTrigger(ctx: SkillContext): boolean;
  execute(ctx: SkillContext): Promise<void> | void;
}

/** 技能触发钩子点（引擎调用） */
export type SkillHook =
  | 'phase_start'
  | 'phase_end'
  | 'use_card'
  | 'become_target'
  | 'sha_target'
  | 'counter_card'
  | 'damage_modify'
  | 'damaged'
  | 'dying'
  | 'judge_result'
  | 'turn_start'
  | 'turn_end'
  | 'kill';

export class SkillManager {
  constructor(private registry: ReadonlyMap<string, SkillDefinition>) {}

  private getDefinitions(): SkillDefinition[] {
    return [...this.registry.values()];
  }

  /** 收集某玩家的可触发技能（canTrigger 通过，且该玩家角色确实拥有此技能） */
  collect(
    host: EngineHost,
    player: IPlayer,
    hook: SkillHook,
    ctx: Omit<SkillContext, 'player' | 'host'>,
  ): SkillDefinition[] {
    return this.getDefinitions().filter(
      (d) =>
        // 关键：玩家角色必须拥有该技能（防止注册技能对无关角色误触发）
        player.character?.skills.some((s) => s.skillId === d.skillId) &&
        this.phaseMatchesHook(d, hook) &&
        d.canTrigger({ player, host, ...ctx } as SkillContext),
    );
  }

  private phaseMatchesHook(d: SkillDefinition, hook: SkillHook): boolean {
    const map: Record<SkillHook, SkillPhase[]> = {
      phase_start: ['prepare', 'judge', 'draw', 'play', 'discard', 'end'],
      phase_end: ['prepare', 'judge', 'draw', 'play', 'discard', 'end'],
      use_card: ['use_card'],
      become_target: ['become_target'],
      sha_target: ['sha_target'],
      counter_card: ['counter_card'],
      damage_modify: ['damage'],
      damaged: ['damaged'],
      dying: ['dying'],
      judge_result: ['judge_result'],
      turn_start: ['prepare'],
      turn_end: ['end'],
      kill: ['death'],
    };
    return map[hook].some((p) => d.phases.includes(p));
  }

  /** 触发某玩家的某技能（主动技能先请求确认，被动直接执行） */
  async tryTrigger(
    host: EngineHost,
    player: IPlayer,
    definition: SkillDefinition,
    ctx: Omit<SkillContext, 'player' | 'host'>,
  ): Promise<void> {
    // 关键：复用同一 ctx 对象并注入 player/host —— 技能对 ctx 可变字段（cancelled/result）的修改必须被引擎读取到
    const fullCtx = ctx as SkillContext;
    fullCtx.player = player;
    fullCtx.host = host;
    if (definition.triggerType === 'passive') {
      await definition.execute(fullCtx);
      return;
    }
    // 主动技能：请求玩家确认发动
    const act = await host.request({
      requestId: nextRequestId(),
      playerId: player.playerId,
      kind: 'use_skill',
      text: `是否发动技能【${definition.name}】？`,
      options: [
        { id: 'use', text: `发动【${definition.name}】` },
        { id: 'decline', text: '不发动' },
      ],
      meta: { skillId: definition.skillId },
    });
    if (act.type === 'respond' && act.option === 'use') {
      await definition.execute(fullCtx);
    }
  }
}

/** 玩家是否拥有某技能（引擎内联交互点用） */
export function playerHasSkill(player: IPlayer, skillId: string): boolean {
  return player.character?.skills.some((s) => s.skillId === skillId) ?? false;
}
