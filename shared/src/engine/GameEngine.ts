/**
 * 家人牌 · 游戏引擎（权威服务端运行的核心）
 *
 * 纯逻辑、无平台依赖；通过 InputProvider 注入玩家输入（服务端 socket / 测试脚本）。
 * 规则依据《开发规范及详细规则文档.md》。
 */
import {
  TURN_PHASES,
  type ICard,
  type IGameConfig,
  type IGameState,
  type IPlayer,
} from '../data/Interfaces';
import { DELAYED_CARD_SUB_TYPES, isBlackSuit, isRedSuit, type CardSubType } from '../data/Enums';
import { createFullDeck } from '../data/CardData';
import { getRandomCharacters } from '../data/CharacterData';
import type { ActionRequest, InputProvider, PlayerAction, PromptOption } from './prompts';
import { DECLINE_OPTION, nextRequestId } from './prompts';
import type { Rng } from './rng';
import { rngInt, rngShuffle } from './rng';
import {
  alivePlayers,
  canReach,
  ccwOrder,
  createInitialGameState,
  distanceBetween,
  getPlayer,
  identityName,
  nextAlivePlayer,
  phaseLabel,
  type PlayerInit,
} from './state';
import {
  SkillManager,
  playerHasSkill,
  type DamageOptions,
  type DamageResult,
  type EngineHost,
  type SkillContext,
} from './skills/SkillManager';
import { SKILL_REGISTRY } from './skills/registry';

export interface EngineDeps {
  input: InputProvider;
  rng: Rng;
  config: IGameConfig;
}

const RESPONSE_TIMEOUT_MS = 20_000;

export class GameEngine implements EngineHost {
  readonly state: IGameState;
  private readonly input: InputProvider;
  private readonly rng: Rng;
  private readonly config: IGameConfig;
  private readonly skillMgr = new SkillManager(SKILL_REGISTRY);
  /** 本次锦囊结算不可被无懈可击（梅梅·新闻学大佬"无人质疑"） */
  private wuxieBlocked = false;

  private constructor(deps: EngineDeps, state: IGameState) {
    this.input = deps.input;
    this.rng = deps.rng;
    this.config = deps.config;
    this.state = state;
  }

  /** 创建引擎（新对局） */
  static create(deps: EngineDeps, players: PlayerInit[]): GameEngine {
    const state = createInitialGameState(deps.config, players, deps.rng);
    state.deckCards = rngShuffle(deps.rng, createFullDeck());
    state.gameStarted = true;
    return new GameEngine(deps, state);
  }

  /** 用已有状态构建引擎（测试/断线恢复用） */
  static fromState(deps: EngineDeps, state: IGameState): GameEngine {
    return new GameEngine(deps, state);
  }

  // ─────────────────────────── 引擎宿主实现 ───────────────────────────

  /** 响应类提示超时（技能内部请求沿用房间配置） */
  get responseTimeoutMs(): number {
    return this.config.responseTimeoutMs;
  }

  announce(text: string, meta?: Record<string, unknown>): void {
    const line = meta?.type ? `[${meta.type}] ${text}` : text;
    // 可见性：visibleTo 缺省 = 全员可见；指定 playerId 数组 = 仅这些玩家的视图/日志包含此条
    const visibleTo = (meta?.visibleTo as string[] | undefined) ?? null;
    this.state.logs.push(visibleTo ? { text: line, visibleTo } : line);
    // 内存保护：日志只保留最近 500 条（超时托管全弃牌的对局可能极长）
    if (this.state.logs.length > 500) this.state.logs.splice(0, this.state.logs.length - 400);
    this.input.announce(line, { ...meta, visibleTo });
  }

  async drawCards(playerId: string, n: number): Promise<void> {
    const p = getPlayer(this.state, playerId);
    let drawn = 0;
    for (let i = 0; i < n; i++) {
      const card = this.drawCard();
      if (!card) break;
      card.location = 'hand';
      card.ownerPlayerId = playerId;
      p.handCards.push(card);
      drawn++;
    }
    if (drawn > 0) this.announce(`${p.playerName} 摸了 ${drawn} 张牌`);
  }

  heal(playerId: string, amount: number): void {
    const p = getPlayer(this.state, playerId);
    const before = p.hpCurrent;
    p.hpCurrent = Math.min(p.hpMax, p.hpCurrent + amount);
    const healed = p.hpCurrent - before;
    if (healed > 0) this.announce(`${p.playerName} 回复 ${healed} 点体力`);
  }

  judge(playerId: string, purpose: string): Promise<ICard | null> {
    const card = this.drawCard();
    if (!card) {
      // 规则文档 2.5.2.2.3：两堆皆空视为放弃，判定失败（不抛异常，自动对局可摸空牌堆）
      this.announce('牌堆与弃牌堆皆空，判定失败');
      return Promise.resolve(null);
    }
    this.announce(`${getPlayer(this.state, playerId).playerName} 为【${purpose}】判定：${card.name}（${card.suit} ${card.number}）`);
    card.location = 'discard';
    card.ownerPlayerId = null;
    this.state.discardCards.push(card);
    return Promise.resolve(card);
  }

  request(req: ActionRequest): Promise<PlayerAction> {
    return this.input.request(req);
  }

  discardCards(playerId: string, cardIds: string[]): void {
    const p = getPlayer(this.state, playerId);
    for (const cid of cardIds) {
      const idx = p.handCards.findIndex((c) => c.cardId === cid);
      if (idx >= 0) {
        const card = p.handCards[idx] as ICard;
        p.handCards.splice(idx, 1);
        this.moveCardToDiscard(card);
      }
    }
  }

  moveCardToDiscard(card: ICard): void {
    card.location = 'discard';
    card.ownerPlayerId = null;
    this.state.discardCards.push(card);
  }

  pickRandom<T>(arr: readonly T[]): T | undefined {
    if (arr.length === 0) return undefined;
    return arr[rngInt(this.rng, arr.length)];
  }

  revealTopCard(): ICard | null {
    const card = this.drawCard();
    if (!card) this.announce('牌堆与弃牌堆皆空，无法展示');
    return card;
  }

  async useCard(
    playerId: string,
    cardId: string,
    targets: string[],
    opts: { skipWuxie?: boolean } = {},
  ): Promise<void> {
    const player = getPlayer(this.state, playerId);
    const card = player.handCards.find((c) => c.cardId === cardId);
    if (!card) {
      this.announce('无效操作：牌不在手牌中');
      return;
    }
    const prev = this.wuxieBlocked;
    if (opts.skipWuxie) this.wuxieBlocked = true;
    try {
      await this.resolveCardUse(player, card, card.subType, targets);
    } finally {
      this.wuxieBlocked = prev;
    }
  }

  async dealDamage(
    sourceId: string | null,
    targetId: string,
    amount: number,
    opts: DamageOptions = {},
  ): Promise<boolean> {
    const target = getPlayer(this.state, targetId);
    const source = sourceId ? getPlayer(this.state, sourceId) : null;
    const desc = source ? `${source.playerName}` : '';

    // 技能/防具修改伤害（可免疫）
    const result = await this.hookDamageModify(sourceId, targetId, amount, opts);
    if (result.immune) {
      this.announce(`${target.playerName} 免除了伤害（${result.reason ?? '免疫'}）`);
      return false;
    }
    const finalAmount = Math.max(0, result.amount);
    target.hpCurrent -= finalAmount;
    if (source) source.damageDealtThisTurn = true; // 记录来源方本回合造成过伤害（大橘·养生大师）
    this.announce(`${target.playerName} 受到 ${finalAmount} 点伤害（${desc}）`);
    await this.hookDamaged(sourceId, targetId, finalAmount);
    if (target.hpCurrent <= 0 && target.alive) {
      await this.handleDying(targetId, sourceId);
    }
    return true;
  }

  // ─────────────────────────── 对局流程 ───────────────────────────

  /** 完整对局：选角色 → 发牌 → 循环回合 → 结束 */
  async run(): Promise<IGameState> {
    if (!this.config.charactersPreselected) {
      await this.characterSelection();
    } else {
      // 预选角色：确认已设置；仅在血量未初始化（hpCurrent === 0）时初始化
      for (const p of this.state.players) {
        if (!p.character) throw new Error(`角色未预选: ${p.playerName}`);
        if (p.hpCurrent === 0) {
          p.hpMax = p.character.hpMax + (p.isLord ? 1 : 0);
          p.hpCurrent = p.hpMax;
        }
      }
    }
    for (const p of this.state.players) {
      await this.drawCards(p.playerId, 4);
    }
    const lord = this.state.players.find((p) => p.isLord);
    this.state.currentPlayerId = lord?.playerId ?? this.state.players[0]?.playerId ?? null;
    if (!this.state.currentPlayerId) throw new Error('无玩家');
    this.state.turnNumber = 1;
    this.announce('对局开始！', { type: 'game_start' });

    while (!this.state.gameEnded) {
      await this.runTurn();
      if (this.state.gameEnded) break;
      this.state.turnNumber += 1;
      if (this.config.maxTurns && this.state.turnNumber > this.config.maxTurns) {
        this.state.gameEnded = true;
        this.state.winnerCamp = null;
        this.state.winnerDescription = '达到最大回合数（测试/演示终止）';
        break;
      }
      const next = nextAlivePlayer(this.state, this.state.currentPlayerId!);
      if (!next) break;
      this.state.currentPlayerId = next;
    }
    this.announce(`对局结束：${this.state.winnerDescription}`, { type: 'game_end' });
    return this.state;
  }

  private async runTurn(): Promise<void> {
    const pid = this.state.currentPlayerId!;
    const player = getPlayer(this.state, pid);
    this.announce(`—— ${player.playerName} 的第 ${this.state.turnNumber} 回合 ——`);
    await this.hookTurnStart(pid);
    for (const phase of TURN_PHASES) {
      if (this.state.gameEnded) break;
      this.state.currentTurnPhase = phase;
      this.announce(`${player.playerName} 进入${phaseLabel(phase)}`);
      await this.runPhase(phase);
    }
    // 回合收尾：重置回合级状态
    player.shaUsedCount = 0;
    player.skipPlayPhase = false;
    player.skipDrawPhase = false;
    player.skipDiscardPhase = false;
    player.damageDealtThisTurn = false;
    player.jinangPlayedThisTurn = false;
    player.unlimitedSha = this.hasZhugeNu(player);
    for (const s of player.character?.skills ?? []) s.timesUsedThisTurn = 0;
    await this.hookTurnEnd(pid);
  }

  private async runPhase(phase: IGameState['currentTurnPhase']): Promise<void> {
    const pid = this.state.currentPlayerId!;
    const player = getPlayer(this.state, pid);
    await this.hookPhaseStart(pid, phase);
    switch (phase) {
      case 'prepare':
        break;
      case 'judge':
        await this.runJudgePhase();
        break;
      case 'draw':
        await this.runDrawPhase();
        break;
      case 'play':
        await this.runPlayPhase();
        break;
      case 'discard':
        await this.runDiscardPhase();
        break;
      case 'end':
        await this.hookPhaseEnd(pid, phase);
        break;
    }
  }

  /** 判定阶段：判定区锦囊按"后放置先判定"（judgeCards[0] 为最近放置）依次判定 */
  private async runJudgePhase(): Promise<void> {
    const pid = this.state.currentPlayerId!;
    const p = getPlayer(this.state, pid);
    while (p.judgeCards.length > 0 && !this.state.gameEnded) {
      const card = p.judgeCards[0] as ICard;
      // 判定前可被无懈可击抵消
      const cancelled = await this.wuxieChain(`【${card.name}】的判定`);
      if (cancelled) {
        p.judgeCards.shift();
        this.moveCardToDiscard(card);
        this.announce(`${p.playerName} 的【${card.name}】被无懈可击抵消`);
        continue;
      }
      const judge = await this.judge(pid, card.name);
      p.judgeCards.shift();
      if (!judge) {
        // 无判定牌：判定失败，延时锦囊对判定结果的要求不满足 → 一律按"无效/失败"分支处理
        this.moveCardToDiscard(card);
        if (card.subType === 'shandian') {
          this.announce('无判定牌，闪电移动到下家判定区');
          const nextId = nextAlivePlayer(this.state, pid);
          if (nextId && nextId !== pid) {
            const next = getPlayer(this.state, nextId);
            card.location = 'judge';
            card.ownerPlayerId = nextId;
            next.judgeCards.unshift(card);
          }
        } else {
          this.announce(`无判定牌，【${card.name}】无效`);
          if (card.subType === 'le') p.skipPlayPhase = true;
          if (card.subType === 'bingliang') p.skipDrawPhase = true;
        }
        continue;
      }
      await this.hookJudgeResult(pid, judge, card.name);
      switch (card.subType) {
        case 'le':
          if (isRedSuit(judge.suit)) {
            this.announce(`判定为红桃，${p.playerName} 的【乐不思蜀】无效`);
          } else {
            this.announce(`判定非红桃，${p.playerName} 本回合跳过出牌阶段`);
            p.skipPlayPhase = true;
          }
          this.moveCardToDiscard(card);
          break;
        case 'bingliang':
          if (judge.suit === 'club') {
            this.announce(`判定为梅花，${p.playerName} 的【兵粮寸断】无效`);
          } else {
            this.announce(`判定非梅花，${p.playerName} 本回合跳过摸牌阶段`);
            p.skipDrawPhase = true;
          }
          this.moveCardToDiscard(card);
          break;
        case 'shandian':
          if (isBlackSuit(judge.suit) && judge.number >= 2 && judge.number <= 9) {
            this.announce(`判定为黑桃 ${judge.number}，闪电生效！`);
            this.moveCardToDiscard(card);
            await this.dealDamage(null, pid, 3, { isLightning: true });
          } else {
            this.announce('闪电判定失败，移动到下家判定区');
            const next = nextAlivePlayer(this.state, pid);
            if (next) {
              card.location = 'judge';
              card.ownerPlayerId = next;
              getPlayer(this.state, next).judgeCards.unshift(card);
            } else {
              this.moveCardToDiscard(card);
            }
          }
          break;
        default:
          this.moveCardToDiscard(card);
      }
    }
  }

  private async runDrawPhase(): Promise<void> {
    const pid = this.state.currentPlayerId!;
    const p = getPlayer(this.state, pid);
    if (p.skipDrawPhase) {
      p.skipDrawPhase = false;
      this.announce(`${p.playerName} 被兵粮寸断，跳过摸牌阶段`);
      return;
    }
    await this.drawCards(pid, 2);
  }

  /** 出牌阶段：开放请求，玩家可连续行动直到 end_play */
  private async runPlayPhase(): Promise<void> {
    const pid = this.state.currentPlayerId!;
    const player = getPlayer(this.state, pid);
    if (player.skipPlayPhase) {
      player.skipPlayPhase = false;
      this.announce(`${player.playerName} 被乐不思蜀，跳过出牌阶段`);
      return;
    }
    while (!this.state.gameEnded) {
      const act = await this.input.request({
        requestId: nextRequestId(),
        playerId: pid,
        kind: 'play_phase',
        openPlay: true,
        text: '请出牌，或结束出牌阶段',
        deadlineMs: this.config.playPhaseTimeoutMs, // null=不限时（provider 不装计时器，不回落房间响应超时）
        onTimeout: 'end_turn',
      });
      if (act.type === 'end_play') break;
      if (act.type === 'play_card') {
        await this.resolvePlayCard(pid, act);
        continue;
      }
      if (act.type === 'use_skill') {
        await this.resolveActiveSkill(pid, act);
        continue;
      }
      // 其余动作在出牌阶段非法，忽略
    }
    this.announce(`${player.playerName} 结束出牌阶段`);
  }

  private async runDiscardPhase(): Promise<void> {
    const pid = this.state.currentPlayerId!;
    const p = getPlayer(this.state, pid);
    if (p.skipDiscardPhase) {
      p.skipDiscardPhase = false;
      this.announce(`${p.playerName} 跳过弃牌阶段`);
      return;
    }
    const excess = p.handCards.length - p.hpCurrent;
    if (excess <= 0) return;
    this.announce(`${p.playerName} 需要弃置 ${excess} 张手牌`);
    const act = await this.input.request({
      requestId: nextRequestId(),
      playerId: pid,
      kind: 'discard',
      text: `弃置 ${excess} 张手牌（手牌数 ${p.handCards.length} > 体力 ${p.hpCurrent}）`,
      cardChoices: p.handCards.map((c) => c.cardId),
      deadlineMs: this.config.responseTimeoutMs ?? RESPONSE_TIMEOUT_MS,
      onTimeout: 'decline', // 超时/放弃走下方随机兜底弃牌（不能设 'none'：provider 不装计时器会整局卡死）
    });
    if (act.type === 'choose_cards') {
      const picks = act.cardIds.filter((cid) => p.handCards.some((c) => c.cardId === cid));
      if (picks.length === excess) {
        this.discardCards(pid, picks);
        this.announce(`${p.playerName} 弃置了 ${picks.length} 张手牌`);
        return;
      }
    }
    // 未有效弃牌（超时/选择数量不对）：系统随机弃满额，防止超时保留手牌
    const randomPicks: string[] = [];
    const pool = [...p.handCards];
    for (let i = 0; i < excess && pool.length > 0; i++) {
      const card = this.pickRandom(pool);
      if (!card) break;
      pool.splice(pool.indexOf(card), 1);
      randomPicks.push(card.cardId);
    }
    if (randomPicks.length > 0) {
      this.discardCards(pid, randomPicks);
      const reason = act.type === 'respond' ? act.reason : undefined;
      this.announce(
        `${p.playerName} ${reason === 'managed' ? '托管中未主动弃牌' : '超时未弃牌'}，系统随机弃置 ${randomPicks.length} 张手牌`,
      );
    }
  }

  // ─────────────────────────── 角色选择与发牌 ───────────────────────────

  private async characterSelection(): Promise<void> {
    // 选角顺序：主公先公开选，其余按座位顺序；已选角色从候选池排除（不重复）
    const ordered = [...this.state.players].sort((a, b) => Number(b.isLord) - Number(a.isLord));
    const taken = new Set<string>();
    for (const p of ordered) {
      const candidates = getRandomCharacters(3, () => this.rng.next(), taken);
      const act = await this.input.request({
        requestId: nextRequestId(),
        playerId: p.playerId,
        kind: 'choose_character',
        text: p.isLord ? '你是主公！请先公开选择你的角色' : '请选择你的角色（选择后全员可见）',
        options: candidates.map((c) => ({ id: c.characterId, text: `${c.name}（${c.hpMax}血）` })),
        deadlineMs: 60_000, // 决策 #12：选角 60s 超时自动选第一项
        onTimeout: 'decline',
        meta: {
          // 选角屏渲染所需：自己的身份（先拿身份再选角）+ 候选角色完整信息（含技能）
          identity: p.identity?.identityType ?? null,
          identityName: p.identity?.name ?? '',
          identityDescription: p.identity?.description ?? '',
          isLord: p.isLord,
          candidates: candidates.map((c) => ({
            characterId: c.characterId,
            name: c.name,
            hpMax: c.hpMax,
            skills: c.skills.map((s) => ({ name: s.name, description: s.description })),
          })),
        },
      });
      const chosen =
        act.type === 'choose_character'
          ? (candidates.find((c) => c.characterId === act.characterId) ?? candidates[0])
          : candidates[0];
      if (!chosen) throw new Error(`角色选择失败: ${p.playerName}`);
      taken.add(chosen.characterId); // 已选角色不再出现在后续玩家候选中
      p.character = chosen;
      p.hpMax = chosen.hpMax + (p.isLord ? 1 : 0);
      p.hpCurrent = p.hpMax;
      this.announce(`${p.playerName} 选择了【${chosen.name}】`); // 身份是隐藏信息，公告不得带身份
    }
  }

  /** 从牌堆抽一张（牌堆空则洗入弃牌堆；两堆皆空返回 null） */
  private drawCard(): ICard | null {
    if (this.state.deckCards.length === 0) {
      // 处理区亮牌（五谷丰登待选）不参与洗牌回收，否则选牌中途牌会凭空消失
      const recyclable = this.state.discardCards.filter((c) => c.location !== 'processing');
      if (recyclable.length === 0) return null;
      this.state.deckCards = rngShuffle(this.rng, recyclable);
      this.state.discardCards = this.state.discardCards.filter((c) => c.location === 'processing');
      for (const c of this.state.deckCards) {
        c.location = 'deck';
        c.ownerPlayerId = null;
      }
      this.announce('牌堆耗尽，弃牌堆洗入牌堆');
    }
    return this.state.deckCards.pop() ?? null;
  }

  // ─────────────────────────── 出牌解析 ───────────────────────────

  private async resolvePlayCard(pid: string, act: Extract<PlayerAction, { type: 'play_card' }>): Promise<void> {
    const player = getPlayer(this.state, pid);
    const card = player.handCards.find((c) => c.cardId === act.cardId);
    if (!card) {
      this.announce('无效操作：牌不在手牌中');
      return;
    }
    if (act.extraCardIds?.length) {
      for (const cid of act.extraCardIds) {
        if (cid === act.cardId || !player.handCards.some((c) => c.cardId === cid)) {
          this.announce('无效操作：附加牌不在手牌中');
          return;
        }
      }
    }
    const asSubType = act.asSubType ?? card.subType;
    await this.resolveCardUse(player, card, asSubType, act.targets, act.extraCardIds);
  }

  /** 出牌解析核心（供 useCard / 技能调用；含合法性校验、反制钩子、效果结算） */
  private async resolveCardUse(
    player: IPlayer,
    card: ICard,
    asSubType: CardSubType,
    targets: string[],
    extraCardIds?: string[],
  ): Promise<void> {
    const act = {
      cardId: card.cardId,
      extraCardIds,
      targets,
      asSubType,
    } as Extract<PlayerAction, { type: 'play_card' }>;
    const check = this.validatePlay(player, card, asSubType, act);
    if (!check.ok) {
      this.announce(`不能使用【${card.name}】：${check.reason}`);
      return;
    }
    // 附加牌（丈八蛇矛等）先弃置
    if (extraCardIds) this.discardCards(player.playerId, extraCardIds);
    // 移出主牌
    player.handCards.splice(player.handCards.indexOf(card), 1);
    this.announce(`${player.playerName} 使用【${card.name}】`);
    await this.hookUseCard(player.playerId, card);
    // 杠精本杠：回合外他人可打出相同牌反制
    if (await this.hookCounterCard(player.playerId, card)) {
      this.moveCardToDiscard(card);
      return;
    }
    switch (card.cardType) {
      case 'basic':
        await this.resolveBasicCard(player, card, asSubType, act);
        break;
      case 'jinang':
        await this.resolveJinangCard(player, card, asSubType, act);
        break;
      case 'equipment':
        await this.resolveEquipmentCard(player, card);
        break;
    }
    // 结算尾部：只有"哪个牌区都不在"的牌才需要入弃牌堆。
    // 旧实现只看 location==='hand'，牌堆耗尽洗牌后这张牌可能已被别人抽走，
    // 再塞一次会让同一张牌同时出现在手牌与弃牌堆（五谷/无中生有都能触发）。
    if (!this.isCardInAnyZone(card)) this.moveCardToDiscard(card);
  }

  /** 该牌是否已在某个牌区（手牌/装备/判定/牌堆/弃牌堆） */
  private isCardInAnyZone(card: ICard): boolean {
    if (card.location === 'equipment' || card.location === 'judge' || card.location === 'deck') return true;
    if (this.state.discardCards.includes(card)) return true; // 已弃置（可能随后被洗回牌堆再被抽走）
    return this.state.players.some((p) => p.handCards.includes(card));
  }

  /** 出牌合法性校验 */
  private validatePlay(
    player: IPlayer,
    card: ICard,
    asSubType: CardSubType,
    act: Extract<PlayerAction, { type: 'play_card' }>,
  ): { ok: boolean; reason?: string } {
    if (card.cardType === 'jinang' && asSubType === 'wuxie') {
      return { ok: false, reason: '无懈可击只能在响应时使用' };
    }
    if (asSubType === 'shan') {
      return { ok: false, reason: '闪只能用于响应' };
    }
    if (card.cardType === 'basic') {
      // 小彩彩·真性情：可将闪当杀使用（格挡当攻击）
      if (card.subType === 'shan' && asSubType === 'sha' && !playerHasSkill(player, 'xiaocaicai_s1')) {
        return { ok: false, reason: '只有【真性情】可将闪当杀使用' };
      }
      if (asSubType === 'sha') {
        const limit = player.unlimitedSha ? Number.POSITIVE_INFINITY : 1;
        if (player.shaUsedCount >= limit) return { ok: false, reason: '本回合出杀次数已达上限' };
        const targets = act.targets;
        if (targets.length === 0) return { ok: false, reason: '杀需要选择目标' };
        for (const tid of targets) {
          const t = getPlayer(this.state, tid);
          if (!t.alive || tid === player.playerId) return { ok: false, reason: '目标无效' };
          if (!canReach(this.state, player.playerId, tid)) return { ok: false, reason: '目标不在攻击范围内' };
        }
        return { ok: true };
      }
      if (asSubType === 'tao') {
        if (player.hpCurrent >= player.hpMax) return { ok: false, reason: '体力已满，不能使用桃' };
        return { ok: true };
      }
      return { ok: false, reason: '无效子类型' };
    }
    if (card.cardType === 'jinang') {
      return this.validateJinang(player, card, asSubType, act);
    }
    return { ok: true }; // 装备
  }

  private validateJinang(
    player: IPlayer,
    card: ICard,
    asSubType: CardSubType,
    act: Extract<PlayerAction, { type: 'play_card' }>,
  ): { ok: boolean; reason?: string } {
    const needTarget = (reason: string) => {
      const targets = act.targets;
      if (targets.length !== 1) return { ok: false, reason };
      const t = getPlayer(this.state, targets[0] as string);
      if (!t.alive || t.playerId === player.playerId) return { ok: false, reason: '目标无效' };
      return { ok: true, target: t } as { ok: boolean; reason?: string };
    };
    const needReach = (reason: string) => {
      const r = needTarget(reason);
      if (!r.ok) return r;
      if (!canReach(this.state, player.playerId, act.targets[0] as string)) {
        return { ok: false, reason: '目标不在距离 1 内' };
      }
      return r;
    };
    switch (asSubType) {
      case 'nanman':
      case 'wanjian':
      case 'taoyuan':
      case 'wugu':
        return { ok: true }; // 目标自动计算
      case 'wuzhong':
        return act.targets.length === 0 || (act.targets.length === 1 && act.targets[0] === player.playerId)
          ? { ok: true }
          : { ok: false, reason: '无中生有只能对自己使用' };
      case 'shunshou':
        return needReach('顺手牵羊需要选择距离 1 内的目标');
      case 'le':
        return needReach('乐不思蜀需要选择距离 1 内的目标');
      case 'guochai':
      case 'juedou':
      case 'bingliang':
        return needTarget(`${card.name}需要选择一名目标`);
      case 'shandian':
        // 闪电：直接放入自己判定区，无需目标（判定失败自动流转下家）
        return { ok: true };
      default:
        return { ok: false, reason: '无效锦囊' };
    }
  }

  /** 基本牌结算：杀 / 桃 */
  private async resolveBasicCard(
    player: IPlayer,
    card: ICard,
    asSubType: CardSubType,
    act: Extract<PlayerAction, { type: 'play_card' }>,
  ): Promise<void> {
    if (asSubType === 'tao') {
      this.heal(player.playerId, 1);
      this.moveCardToDiscard(card);
      return;
    }
    if (asSubType === 'sha') {
      player.shaUsedCount += 1;
      const targets = act.targets.length > 0 ? act.targets : [''];
      for (const tid of targets) {
        if (!tid || this.state.gameEnded) continue;
        const target = getPlayer(this.state, tid);
        if (!target.alive) continue;
        await this.resolveShaAgainst(player, card, target);
      }
      this.moveCardToDiscard(card);
      return;
    }
    this.moveCardToDiscard(card);
  }

  /** 杀对单目标结算（含雌雄/八卦/闪/青龙/贯石/寒冰/伤害） */
  private async resolveShaAgainst(attacker: IPlayer, shaCard: ICard, target: IPlayer): Promise<void> {
    this.announce(`${attacker.playerName} 对 ${target.playerName} 出【杀】`);
    await this.hookBecomeTarget(target.playerId, shaCard, attacker.playerId);

    // 曾大·曾氏家族（限定技）：让德忠代出杀（攻击）
    const zengdaS3 = attacker.character?.skills.find((s) => s.skillId === 'zengda_s3');
    if (zengdaS3 && !zengdaS3.limitedUsed) {
      const dez = this.state.players.find((p) => p.alive && p.character?.characterId === 'cengdezhong');
      if (dez && dez.handCards.some((c) => c.subType === 'sha')) {
        const pick = await this.input.request({
          requestId: nextRequestId(),
          playerId: attacker.playerId,
          kind: 'skill_choice',
          text: `【曾氏家族】让 ${dez.playerName} 代你出这张杀？（限定技）`,
          options: [
            { id: 'use', text: '发动（德忠出杀，摸 1 张）' },
            DECLINE_OPTION,
          ],
          deadlineMs: this.config.responseTimeoutMs ?? RESPONSE_TIMEOUT_MS,
          onTimeout: 'decline',
        });
        if (pick.type === 'respond' && pick.option === 'use') {
          const shaOfDez = dez.handCards.find((c) => c.subType === 'sha');
          if (shaOfDez) {
            dez.handCards.splice(dez.handCards.indexOf(shaOfDez), 1);
            this.moveCardToDiscard(shaOfDez);
            zengdaS3.limitedUsed = true;
            await this.drawCards(dez.playerId, 1);
            this.announce(`${dez.playerName} 替 ${attacker.playerName} 打出【杀】（曾氏家族）`);
          }
        }
      }
    }

    // 出杀指定目标后（阿花·男人只有挂在墙上才会老实）
    await this.hookShaTargeted(attacker, target);

    // 雌雄双股剑：异性目标
    const cixiong = attacker.equipmentCards.find((c) => c.name === '雌雄双股剑');
    if (
      cixiong &&
      target.character &&
      attacker.character &&
      target.character.gender !== attacker.character.gender
    ) {
      const opts: PromptOption[] = [{ id: 'discard', text: `令 ${target.playerName} 弃置 1 张手牌` }];
      if (target.handCards.length > 0) opts.push({ id: 'draw', text: '自己摸 1 张牌' });
      const choice = await this.input.request({
        requestId: nextRequestId(),
        playerId: attacker.playerId,
        kind: 'skill_choice',
        text: '发动【雌雄双股剑】？',
        options: opts,
        deadlineMs: this.config.responseTimeoutMs ?? RESPONSE_TIMEOUT_MS,
        onTimeout: 'decline',
      });
      if (choice.type === 'respond' && choice.option === 'discard' && target.handCards.length > 0) {
        this.discardRandomCards(target.playerId, 1);
      } else if (choice.type === 'respond' && choice.option === 'draw') {
        await this.drawCards(attacker.playerId, 1);
      }
    }

    const shanPlayed = await this.askShan(target, attacker);
    if (shanPlayed) {
      // 青龙偃月刀：再出一张杀
      const qinglong = attacker.equipmentCards.find((c) => c.name === '青龙偃月刀');
      if (qinglong && attacker.alive && this.hasPlayableSha(attacker)) {
        const actQ = await this.input.request({
          requestId: nextRequestId(),
          playerId: attacker.playerId,
          kind: 'skill_choice',
          text: '发动【青龙偃月刀】，对同一目标再出一张杀？',
          options: [
            ...attacker.handCards.filter((c) => c.subType === 'sha').map((c) => ({ id: `sha:${c.cardId}`, text: `打出【${c.name}】`, cardId: c.cardId })),
            DECLINE_OPTION,
          ],
          deadlineMs: this.config.responseTimeoutMs ?? RESPONSE_TIMEOUT_MS,
          onTimeout: 'decline',
        });
        if (actQ.type === 'respond' && actQ.option.startsWith('sha:') && actQ.option) {
          const shaId = actQ.option.slice(4);
          const shaCard2 = attacker.handCards.find((c) => c.cardId === shaId);
          if (shaCard2) {
            attacker.shaUsedCount += 1;
            attacker.handCards.splice(attacker.handCards.indexOf(shaCard2), 1);
            this.moveCardToDiscard(shaCard2);
            await this.resolveShaAgainst(attacker, shaCard2, target);
          }
        }
      }
      // 贯石斧：弃 2 张牌令杀生效
      const guanshi = attacker.equipmentCards.find((c) => c.name === '贯石斧');
      if (guanshi && attacker.alive && attacker.handCards.length >= 2) {
        const actG = await this.input.request({
          requestId: nextRequestId(),
          playerId: attacker.playerId,
          kind: 'skill_choice',
          text: '发动【贯石斧】：弃 2 张手牌，令此【杀】仍然生效？',
          options: [
            { id: 'use', text: '发动' },
            DECLINE_OPTION,
          ],
          deadlineMs: this.config.responseTimeoutMs ?? RESPONSE_TIMEOUT_MS,
          onTimeout: 'decline',
        });
        if (actG.type === 'respond' && actG.option === 'use') {
          const actPick = await this.input.request({
            requestId: nextRequestId(),
            playerId: attacker.playerId,
            kind: 'choose_cards',
            text: '选择 2 张手牌弃置',
            cardChoices: attacker.handCards.map((c) => c.cardId),
            deadlineMs: this.config.responseTimeoutMs ?? RESPONSE_TIMEOUT_MS,
            onTimeout: 'decline',
          });
          const picks =
            actPick.type === 'choose_cards'
              ? actPick.cardIds.filter((cid) => attacker.handCards.some((c) => c.cardId === cid)).slice(0, 2)
              : [];
          if (picks.length === 2) {
            this.discardCards(attacker.playerId, picks);
            await this.dealShaDamage(attacker, target, shaCard);
          }
        }
      }
      return;
    }

    // 寒冰剑：防止伤害改为弃目标 2 张牌
    const hanbing = attacker.equipmentCards.find((c) => c.name === '寒冰剑');
    const targetTotal = target.handCards.length + target.equipmentCards.length + target.judgeCards.length;
    if (hanbing && attacker.alive && targetTotal >= 2) {
      const actH = await this.input.request({
        requestId: nextRequestId(),
        playerId: attacker.playerId,
        kind: 'skill_choice',
        text: '发动【寒冰剑】：防止此伤害，改为弃置目标 2 张牌？',
        options: [
          { id: 'use', text: '发动' },
          DECLINE_OPTION,
        ],
        deadlineMs: this.config.responseTimeoutMs ?? RESPONSE_TIMEOUT_MS,
        onTimeout: 'decline',
      });
      if (actH.type === 'respond' && actH.option === 'use') {
        const targetCards = [
          ...target.handCards.map((c) => c.cardId),
          ...target.equipmentCards.map((c) => c.cardId),
          ...target.judgeCards.map((c) => c.cardId),
        ];
        const actPick = await this.input.request({
          requestId: nextRequestId(),
          playerId: attacker.playerId,
          kind: 'choose_cards',
          text: `选择 ${target.playerName} 的 2 张牌弃置`,
          cardChoices: targetCards,
          deadlineMs: this.config.responseTimeoutMs ?? RESPONSE_TIMEOUT_MS,
          onTimeout: 'decline',
        });
        const picks =
          actPick.type === 'choose_cards'
            ? actPick.cardIds.filter((cid) => targetCards.includes(cid)).slice(0, 2)
            : [];
        if (picks.length === 2) {
          this.discardAnyCards(target.playerId, picks);
          this.announce(`${target.playerName} 的 2 张牌被【寒冰剑】弃置`);
          return;
        }
      }
    }
    await this.dealShaDamage(attacker, target, shaCard);
  }

  private async dealShaDamage(attacker: IPlayer, target: IPlayer, shaCard: ICard): Promise<void> {
    await this.dealDamage(attacker.playerId, target.playerId, 1, {
      isSha: true,
      isBasic: true,
      isNormalAttack: true,
      isBlackSha: isBlackSuit(shaCard.suit),
    });
  }

  /** 询问目标是否出闪（八卦阵/曾氏家族代闪/真性情杀当闪） */
  private async askShan(target: IPlayer, attacker: IPlayer): Promise<boolean> {
    // 曾大·曾氏家族（限定技）：让德忠代出闪
    const zengdaS3 = target.character?.skills.find((s) => s.skillId === 'zengda_s3');
    if (zengdaS3 && !zengdaS3.limitedUsed) {
      const dez = this.state.players.find((p) => p.alive && p.character?.characterId === 'cengdezhong');
      if (dez && dez.handCards.some((c) => c.subType === 'shan')) {
        const pick = await this.input.request({
          requestId: nextRequestId(),
          playerId: target.playerId,
          kind: 'skill_choice',
          text: `【曾氏家族】让 ${dez.playerName} 代你出闪？（限定技）`,
          options: [
            { id: 'use', text: '发动（德忠出闪，摸 1 张）' },
            DECLINE_OPTION,
          ],
          deadlineMs: this.config.responseTimeoutMs ?? RESPONSE_TIMEOUT_MS,
          onTimeout: 'decline',
        });
        if (pick.type === 'respond' && pick.option === 'use') {
          const shan = dez.handCards.find((c) => c.subType === 'shan');
          if (shan) {
            dez.handCards.splice(dez.handCards.indexOf(shan), 1);
            this.moveCardToDiscard(shan);
            zengdaS3.limitedUsed = true;
            await this.drawCards(dez.playerId, 1);
            this.announce(`${dez.playerName} 替 ${target.playerName} 打出【闪】（曾氏家族）`);
            return true;
          }
        }
      }
    }
    const bagua = target.equipmentCards.find((c) => c.name === '八卦阵');
    if (bagua) {
      const j = await this.judge(target.playerId, '八卦阵');
      if (j && isRedSuit(j.suit)) {
        this.announce(`八卦阵判定为红色，${target.playerName} 视为打出闪`);
        return true;
      }
      this.announce(`八卦阵判定为黑色，${target.playerName} 需正常出闪`);
    }
    const shanCards = target.handCards.filter((c) => c.subType === 'shan');
    // 小彩彩·真性情：可将杀当闪使用（攻击当格挡）
    const shaAsShan = playerHasSkill(target, 'xiaocaicai_s1') ? target.handCards.filter((c) => c.subType === 'sha') : [];
    if (shanCards.length + shaAsShan.length === 0) return false;
    const act = await this.input.request({
      requestId: nextRequestId(),
      playerId: target.playerId,
      kind: 'respond_shan',
      text: `${attacker.playerName} 对你出【杀】，是否出闪？`,
      options: [
        ...shanCards.map((c) => ({ id: `shan:${c.cardId}`, text: `打出【闪】`, cardId: c.cardId })),
        ...shaAsShan.map((c) => ({ id: `shan:${c.cardId}`, text: `打出【杀】当闪（真性情）`, cardId: c.cardId })),
        DECLINE_OPTION,
      ],
      deadlineMs: this.config.responseTimeoutMs ?? RESPONSE_TIMEOUT_MS,
      onTimeout: 'decline',
    });
    if (act.type === 'respond' && act.option.startsWith('shan:') && act.option) {
      const shanId = act.option.slice(5);
      const shan = target.handCards.find((c) => c.cardId === shanId);
      if (shan) {
        target.handCards.splice(target.handCards.indexOf(shan), 1);
        this.moveCardToDiscard(shan);
        this.announce(`${target.playerName} 打出【闪】`);
        return true;
      }
    }
    return false;
  }

  /** 锦囊结算（含无懈可击链） */
  private async resolveJinangCard(
    player: IPlayer,
    card: ICard,
    asSubType: CardSubType,
    act: Extract<PlayerAction, { type: 'play_card' }>,
  ): Promise<void> {
    if (DELAYED_CARD_SUB_TYPES.has(asSubType as never)) {
      await this.resolveDelayedJinang(player, card, asSubType, act);
      return;
    }
    const targetId = act.targets[0] ?? null;
    switch (asSubType) {
      case 'nanman': {
        this.moveCardToDiscard(card);
        for (const t of ccwOrder(this.state, player.playerId, [player.playerId])) {
          if (!t.alive || this.state.gameEnded) continue;
          if (await this.wuxieChain(`${card.name} 对 ${t.playerName} 的效果`)) continue;
          if (await this.hookBecomeTarget(t.playerId, card, player.playerId)) continue; // 可钦董·理解能力0分
          const used = await this.askPlayCardForResponse(t, 'sha', `${player.playerName} 使用【南蛮入侵】，请打出【杀】`);
          if (!used) {
            this.announce(`${t.playerName} 未打出杀`);
            await this.dealDamage(player.playerId, t.playerId, 1, { isJinang: true, isNormalAttack: true });
          }
        }
        break;
      }
      case 'wanjian': {
        this.moveCardToDiscard(card);
        for (const t of ccwOrder(this.state, player.playerId, [player.playerId])) {
          if (!t.alive || this.state.gameEnded) continue;
          if (await this.wuxieChain(`${card.name} 对 ${t.playerName} 的效果`)) continue;
          if (await this.hookBecomeTarget(t.playerId, card, player.playerId)) continue;
          const used = await this.askPlayCardForResponse(t, 'shan', `${player.playerName} 使用【万箭齐发】，请打出【闪】`);
          if (!used) {
            this.announce(`${t.playerName} 未打出闪`);
            await this.dealDamage(player.playerId, t.playerId, 1, { isJinang: true, isNormalAttack: true });
          }
        }
        break;
      }
      case 'taoyuan': {
        this.moveCardToDiscard(card);
        for (const t of ccwOrder(this.state, player.playerId)) {
          if (!t.alive || this.state.gameEnded) continue;
          if (await this.wuxieChain(`${card.name} 对 ${t.playerName} 的效果`)) continue;
          if (await this.hookBecomeTarget(t.playerId, card, player.playerId)) continue;
          if (t.hpCurrent < t.hpMax) this.heal(t.playerId, 1);
        }
        break;
      }
      case 'wugu': {
        // 简化：整张五谷丰登被无懈则全体无效（xlsx 注明可单体抵消，v1 按整张处理）
        if (await this.wuxieCancelled(card)) break;
        this.moveCardToDiscard(card);
        const count = alivePlayers(this.state).length;
        const revealed: ICard[] = [];
        for (let i = 0; i < count; i++) {
          const c = this.drawCard();
          if (c) {
            // 亮牌必须进入弃牌堆容器（location='processing'）：视图的 processingCards 从这里过滤，
            // 否则客户端中央区恒为空、无法点选
            c.location = 'processing';
            c.ownerPlayerId = null;
            this.state.discardCards.push(c);
            revealed.push(c);
          }
        }
        if (revealed.length === 0) break;
        this.announce(`【五谷丰登】亮出：${revealed.map((c) => c.name).join('、')}`);
        for (const t of ccwOrder(this.state, player.playerId)) {
          if (!t.alive || this.state.gameEnded) break;
          const remaining = () => revealed.filter((c) => c.location === 'processing').map((c) => c.cardId);
          const actP = await this.input.request({
            requestId: nextRequestId(),
            playerId: t.playerId,
            kind: 'choose_cards',
            text: `从【五谷丰登】中选择 1 张牌加入手牌`,
            cardChoices: remaining(),
            deadlineMs: this.config.responseTimeoutMs ?? RESPONSE_TIMEOUT_MS,
            onTimeout: 'decline', // 超时/放弃走下方随机拿一张兜底
          });
          let pickedId: string | undefined;
          if (actP.type === 'choose_cards' && actP.cardIds[0] && remaining().includes(actP.cardIds[0])) {
            pickedId = actP.cardIds[0];
          } else {
            // 超时/托管/无效选择：随机拿一张剩余的
            const remainingIds = remaining();
            pickedId = remainingIds.length > 0 ? this.pickRandom(remainingIds) : undefined;
            const reason = actP.type === 'respond' ? actP.reason : undefined;
            if (pickedId) {
              this.announce(`${t.playerName} ${reason === 'managed' ? '托管中未选择' : '超时未选择'}，系统随机分配一张`);
            }
          }
          if (pickedId) {
            const idx = revealed.findIndex((c) => c.cardId === pickedId && c.location === 'processing');
            if (idx >= 0) {
              const picked = revealed[idx] as ICard;
              const di = this.state.discardCards.indexOf(picked);
              if (di >= 0) this.state.discardCards.splice(di, 1); // 离开处理区（避免残留在弃牌堆）
              picked.location = 'hand';
              picked.ownerPlayerId = t.playerId;
              t.handCards.push(picked);
              this.announce(`${t.playerName} 获得了【${picked.name}】`);
            }
          }
        }
        for (const c of revealed) {
          // 剩余牌亮出时已放入弃牌堆，这里只需把 location 从 processing 改成 discard
          if (c.location === 'processing') c.location = 'discard';
        }
        break;
      }
      case 'wuzhong': {
        if (await this.wuxieCancelled(card)) break;
        this.moveCardToDiscard(card);
        if (await this.hookBecomeTarget(player.playerId, card, player.playerId)) break; // 目标是自己
        await this.drawCards(player.playerId, 2);
        break;
      }
      case 'shunshou': {
        if (await this.wuxieCancelled(card)) break;
        this.moveCardToDiscard(card);
        if (!targetId) break;
        if (await this.hookBecomeTarget(targetId, card, player.playerId)) break;
        const taken = await this.chooseCardFromTarget(player, targetId, '获得');
        if (taken) {
          taken.location = 'hand';
          taken.ownerPlayerId = player.playerId;
          player.handCards.push(taken);
          this.announce(`${player.playerName} 获得 ${getPlayer(this.state, targetId).playerName} 的【${taken.name}】`);
        }
        break;
      }
      case 'guochai': {
        if (await this.wuxieCancelled(card)) break;
        this.moveCardToDiscard(card);
        if (!targetId) break;
        if (await this.hookBecomeTarget(targetId, card, player.playerId)) break;
        const dropped = await this.chooseCardFromTarget(player, targetId, '弃置', true); // 不能拆他人判定区延时锦囊
        if (dropped) this.announce(`${getPlayer(this.state, targetId).playerName} 的【${dropped.name}】被弃置`);
        break;
      }
      case 'juedou': {
        if (await this.wuxieCancelled(card)) break;
        this.moveCardToDiscard(card);
        if (!targetId) break;
        if (await this.hookBecomeTarget(targetId, card, player.playerId)) break;
        await this.resolveDuel(player, getPlayer(this.state, targetId));
        break;
      }
      default:
        this.moveCardToDiscard(card);
    }
  }

  /** 延时锦囊：放置目标判定区 */
  private async resolveDelayedJinang(
    player: IPlayer,
    card: ICard,
    asSubType: CardSubType,
    act: Extract<PlayerAction, { type: 'play_card' }>,
  ): Promise<void> {
    if (await this.wuxieCancelled(card)) return;
    // 闪电：无需目标，直接放入自己判定区（判定失败自动流转下家）
    const targetId = asSubType === 'shandian' ? player.playerId : act.targets[0];
    if (!targetId) {
      this.moveCardToDiscard(card);
      return;
    }
    if (await this.hookBecomeTarget(targetId, card, player.playerId)) {
      this.moveCardToDiscard(card);
      return;
    }
    const target = getPlayer(this.state, targetId);
    card.location = 'judge';
    card.ownerPlayerId = targetId;
    target.judgeCards.unshift(card); // 后放置的在数组头部，先判定
    this.announce(`${player.playerName} 将【${card.name}】放置到 ${target.playerName} 的判定区`);
  }

  /** 无懈可击链：从当前回合玩家起逆时针询问；返回 true 表示效果被抵消 */
  private async wuxieChain(description: string): Promise<boolean> {
    if (this.wuxieBlocked) return false; // 本次锦囊不可被无懈（梅梅·新闻学大佬）
    const order = ccwOrder(this.state, this.state.currentPlayerId!);
    return this.wuxieRound(order, description);
  }

  private async wuxieRound(order: IPlayer[], description: string): Promise<boolean> {
    for (const p of order) {
      if (!p.alive) continue;
      const wuxie = p.handCards.find((c) => c.subType === 'wuxie');
      if (!wuxie) continue;
      const act = await this.input.request({
        requestId: nextRequestId(),
        playerId: p.playerId,
        kind: 'play_wuxie',
        text: `是否对【${description}】使用无懈可击？`,
        options: [
          { id: 'use', text: '打出【无懈可击】', cardId: wuxie.cardId },
          DECLINE_OPTION,
        ],
        deadlineMs: this.config.responseTimeoutMs ?? RESPONSE_TIMEOUT_MS,
        onTimeout: 'decline',
      });
      if (act.type === 'respond' && act.option === 'use') {
        p.handCards.splice(p.handCards.indexOf(wuxie), 1);
        this.moveCardToDiscard(wuxie);
        this.announce(`${p.playerName} 对【${description}】使用无懈可击`);
        const rest = ccwOrder(this.state, p.playerId).filter((x) => x.playerId !== p.playerId);
        const cancelled = await this.wuxieRound(rest, `无懈可击(${description})`);
        return !cancelled; // 无懈生效 → 原效果被抵消；无懈被抵消 → 原效果恢复
      }
    }
    return false;
  }

  /** 单目标锦囊的无懈判定：抵消时记录日志 */
  private async wuxieCancelled(card: ICard): Promise<boolean> {
    const cancelled = await this.wuxieChain(`${card.name}`);
    if (cancelled) this.announce(`【${card.name}】被无懈可击抵消`);
    return cancelled;
  }

  /** 决斗：双方轮流打出杀 */
  private async resolveDuel(initiator: IPlayer, target: IPlayer): Promise<void> {
    let attacker = initiator;
    let defender = target;
    while (!this.state.gameEnded) {
      const used = await this.askPlayCardForResponse(
        defender,
        'sha',
        `${attacker.playerName} 与你【决斗】，请打出【杀】`,
      );
      if (!used) {
        this.announce(`${defender.playerName} 在决斗中未打出杀`);
        await this.dealDamage(attacker.playerId, defender.playerId, 1, { isJinang: true, isNormalAttack: true });
        return;
      }
      const tmp = attacker;
      attacker = defender;
      defender = tmp;
    }
  }

  /** 响应型打出：从手牌中打出一张指定子类型的牌（南蛮打杀/万箭打闪/决斗打杀；真性情可反向替代） */
  private async askPlayCardForResponse(p: IPlayer, subType: CardSubType, text: string): Promise<boolean> {
    const usable = p.handCards.filter((c) => c.subType === subType);
    // 小彩彩·真性情：杀闪互转（打杀可用闪、打闪可用杀）
    const swapped = playerHasSkill(p, 'xiaocaicai_s1')
      ? p.handCards.filter((c) => (subType === 'sha' ? c.subType === 'shan' : c.subType === 'sha'))
      : [];
    if (usable.length + swapped.length === 0) return false;
    const act = await this.input.request({
      requestId: nextRequestId(),
      playerId: p.playerId,
      kind: subType === 'sha' ? 'play_sha_response' : 'play_shan_response',
      text,
      options: [
        ...usable.map((c) => ({ id: `card:${c.cardId}`, text: `打出【${c.name}】`, cardId: c.cardId })),
        ...swapped.map((c) => ({ id: `card:${c.cardId}`, text: `打出【${c.name}】当${subType === 'sha' ? '杀' : '闪'}（真性情）`, cardId: c.cardId })),
        DECLINE_OPTION,
      ],
      deadlineMs: this.config.responseTimeoutMs ?? RESPONSE_TIMEOUT_MS,
      onTimeout: 'decline',
    });
    if (act.type === 'respond' && act.option.startsWith('card:') && act.option) {
      const cid = act.option.slice(5);
      const card = p.handCards.find((c) => c.cardId === cid);
      if (card) {
        p.handCards.splice(p.handCards.indexOf(card), 1);
        this.moveCardToDiscard(card);
        this.announce(`${p.playerName} 打出【${card.name}】`);
        return true;
      }
    }
    return false;
  }

  /** 从目标处选择一张牌（手牌随机/装备/判定区），用于顺手牵羊/过河拆桥 */
  private async chooseCardFromTarget(
    user: IPlayer,
    targetId: string,
    action: '获得' | '弃置',
    judgeBlocked = false, // 过河拆桥：不能弃他人判定区的延时锦囊（规则 2.4.3.1；目标是自己的场合不限制）
  ): Promise<ICard | null> {
    const target = getPlayer(this.state, targetId);
    const opts: PromptOption[] = [];
    if (target.handCards.length > 0) opts.push({ id: 'hand', text: `手牌（随机）` });
    for (const c of target.equipmentCards) opts.push({ id: `card:${c.cardId}`, text: `装备区【${c.name}】`, cardId: c.cardId });
    for (const c of target.judgeCards) {
      if (judgeBlocked && user.playerId !== targetId && DELAYED_CARD_SUB_TYPES.has(c.subType as never)) continue;
      opts.push({ id: `card:${c.cardId}`, text: `判定区【${c.name}】`, cardId: c.cardId });
    }
    if (opts.length === 0) return null;
    const act = await this.input.request({
      requestId: nextRequestId(),
      playerId: user.playerId,
      kind: 'choose_target',
      text: `${action} ${target.playerName} 的哪张牌？`,
      options: opts,
      deadlineMs: this.config.responseTimeoutMs ?? RESPONSE_TIMEOUT_MS,
      onTimeout: 'decline',
    });
    if (act.type !== 'respond') return null;
    if (act.option === 'hand') {
      const card = target.handCards[Math.floor(this.rng.next() * target.handCards.length)];
      if (card) {
        target.handCards.splice(target.handCards.indexOf(card), 1);
        return card;
      }
      return null;
    }
    if (act.option.startsWith('card:') && act.option) {
      const cid = act.option.slice(5);
      for (const zone of [target.equipmentCards, target.judgeCards]) {
        const idx = zone.findIndex((c) => c.cardId === cid);
        if (idx >= 0) return zone.splice(idx, 1)[0] ?? null;
      }
    }
    return null;
  }

  /** 装备牌：穿戴 + 同类型替换 */
  private async resolveEquipmentCard(player: IPlayer, card: ICard): Promise<void> {
    const slotMap: Record<string, string> = {
      weapon: '武器',
      armor: '防具',
      defensive_horse: '防御马(+1)',
      offensive_horse: '进攻马(-1)',
    };
    const slot = slotMap[card.subType];
    const replaced = player.equipmentCards.find((c) => c.subType === card.subType);
    if (replaced) {
      player.equipmentCards.splice(player.equipmentCards.indexOf(replaced), 1);
      this.moveCardToDiscard(replaced);
      this.announce(`${player.playerName} 替换了${slot}（弃置【${replaced.name}】）`);
    }
    card.location = 'equipment';
    card.ownerPlayerId = player.playerId;
    player.equipmentCards.push(card);
    player.unlimitedSha = this.hasZhugeNu(player); // 装备/替换诸葛连弩后重算
    this.announce(`${player.playerName} 装备了【${card.name}】`);
  }

  // ─────────────────────────── 伤害/濒死/死亡/胜利 ───────────────────────────

  /** 濒死流程：濒死者优先自救，随后逆时针询问他人用桃 */
  private async handleDying(playerId: string, sourceId: string | null): Promise<void> {
    const p = getPlayer(this.state, playerId);
    this.announce(`${p.playerName} 进入濒死状态！`, { type: 'dying' });
    await this.hookDying(playerId);
    while (p.alive && p.hpCurrent <= 0 && !this.state.gameEnded) {
      // 濒死者自己
      const selfSaved = await this.askPlayTao(p, p);
      if (selfSaved) {
        this.heal(playerId, 1);
        continue;
      }
      // 逆时针其他玩家（询问所有能出桃的）
      let saved = false;
      for (const other of ccwOrder(this.state, playerId, [playerId])) {
        if (!other.alive) continue;
        if (await this.askPlayTao(p, other)) {
          this.heal(playerId, 1);
          saved = true;
          break;
        }
      }
      if (!saved) {
        await this.killPlayer(playerId, sourceId);
        break;
      }
    }
  }

  /** 询问一名玩家是否对濒死者使用桃 */
  private async askPlayTao(dying: IPlayer, responder: IPlayer): Promise<boolean> {
    const taos = responder.handCards.filter((c) => c.subType === 'tao');
    if (taos.length === 0) return false;
    const act = await this.input.request({
      requestId: nextRequestId(),
      playerId: responder.playerId,
      kind: 'play_tao',
      text: `${dying.playerName} 濒死，是否使用【桃】？`,
      options: [
        ...taos.map((c) => ({ id: `tao:${c.cardId}`, text: '使用【桃】', cardId: c.cardId })),
        DECLINE_OPTION,
      ],
      deadlineMs: this.config.responseTimeoutMs ?? RESPONSE_TIMEOUT_MS,
      onTimeout: 'decline',
    });
    if (act.type === 'respond' && act.option.startsWith('tao:') && act.option) {
      const taoId = act.option.slice(4);
      const tao = responder.handCards.find((c) => c.cardId === taoId);
      if (tao) {
        responder.handCards.splice(responder.handCards.indexOf(tao), 1);
        this.moveCardToDiscard(tao);
        this.announce(`${responder.playerName} 对 ${dying.playerName} 使用【桃】`);
        return true;
      }
    }
    return false;
  }

  /** 死亡：亮身份、清牌、奖惩、胜利检测 */
  private async killPlayer(playerId: string, killerId: string | null): Promise<void> {
    const p = getPlayer(this.state, playerId);
    p.alive = false;
    p.identityVisible = true;
    this.announce(
      `${p.playerName}（${p.character?.name ?? ''}）阵亡，身份为【${identityName(p.identity.identityType)}】`,
      { type: 'death' },
    );
    // 清空所有牌
    for (const c of [...p.handCards, ...p.equipmentCards, ...p.judgeCards]) {
      this.moveCardToDiscard(c);
    }
    p.handCards = [];
    p.equipmentCards = [];
    p.judgeCards = [];
    // 奖惩
    if (killerId && killerId !== playerId) {
      const killer = getPlayer(this.state, killerId);
      if (killer.alive) {
        killer.kills += 1;
        if (p.identity.identityType === 'rebel' && killer.identity.camp === 'loyalist') {
          this.announce(`${killer.playerName} 击杀反贼，摸 3 张牌`);
          await this.drawCards(killerId, 3);
        } else if (p.identity.identityType === 'loyalist' && killer.isLord) {
          const toDiscard = [...killer.handCards.map((c) => c.cardId), ...killer.equipmentCards.map((c) => c.cardId)];
          this.announce(`主公误杀忠臣，弃置所有手牌与装备`);
          for (const cid of toDiscard) {
            const hIdx = killer.handCards.findIndex((c) => c.cardId === cid);
            if (hIdx >= 0) {
              const card = killer.handCards[hIdx] as ICard;
              killer.handCards.splice(hIdx, 1);
              this.moveCardToDiscard(card);
            } else {
              const eIdx = killer.equipmentCards.findIndex((c) => c.cardId === cid);
              if (eIdx >= 0) {
                const card = killer.equipmentCards[eIdx] as ICard;
                killer.equipmentCards.splice(eIdx, 1);
                this.moveCardToDiscard(card);
              }
            }
          }
        }
      }
    }
    await this.hookKill(killerId, playerId);
    this.checkVictory();
  }

  /** 胜利判定（规则文档 2.5.3） */
  private checkVictory(): void {
    if (this.state.gameEnded) return;
    const lord = this.state.players.find((p) => p.isLord);
    if (!lord) return;
    if (!lord.alive) {
      const survivors = alivePlayers(this.state);
      if (survivors.length === 1 && survivors[0]?.identity.identityType === 'spy') {
        this.state.winnerCamp = 'neutral';
        this.state.winnerDescription = '内奸获胜：成为最后存活者';
      } else {
        this.state.winnerCamp = 'rebel';
        this.state.winnerDescription = '反贼获胜：主公阵亡';
      }
      this.state.gameEnded = true;
      return;
    }
    const alive = alivePlayers(this.state);
    const rebels = alive.filter((p) => p.identity.identityType === 'rebel');
    if (rebels.length === 0) {
      const spies = alive.filter((p) => p.identity.identityType === 'spy');
      if (spies.length === 0) {
        this.state.winnerCamp = 'loyalist';
        this.state.winnerDescription = '主公与忠臣获胜：反贼与内奸全部阵亡';
        this.state.gameEnded = true;
      }
      // 内奸仍在：若只剩主公+内奸则继续单挑；否则继续（需消灭内奸）
    }
  }

  // ─────────────────────────── 工具 ───────────────────────────

  private hasZhugeNu(player: IPlayer): boolean {
    const weapon = player.equipmentCards.find((c) => c.subType === 'weapon');
    return weapon?.name === '诸葛连弩';
  }

  private hasPlayableSha(player: IPlayer): boolean {
    return player.handCards.some((c) => c.subType === 'sha');
  }

  private discardRandomCards(playerId: string, n: number): void {
    const p = getPlayer(this.state, playerId);
    const ids = rngShuffle(this.rng, p.handCards.map((c) => c.cardId)).slice(0, n);
    this.discardCards(playerId, ids);
  }

  /** 从任意区域弃牌（寒冰剑：手牌/装备/判定区） */
  private discardAnyCards(playerId: string, cardIds: string[]): void {
    const p = getPlayer(this.state, playerId);
    for (const cid of cardIds) {
      const inHand = p.handCards.findIndex((c) => c.cardId === cid);
      if (inHand >= 0) {
        const card = p.handCards[inHand] as ICard;
        p.handCards.splice(inHand, 1);
        this.moveCardToDiscard(card);
        continue;
      }
      const inEquip = p.equipmentCards.findIndex((c) => c.cardId === cid);
      if (inEquip >= 0) {
        const card = p.equipmentCards[inEquip] as ICard;
        p.equipmentCards.splice(inEquip, 1);
        this.moveCardToDiscard(card);
        if (card.name === '诸葛连弩') p.unlimitedSha = this.hasZhugeNu(p);
        continue;
      }
      const inJudge = p.judgeCards.findIndex((c) => c.cardId === cid);
      if (inJudge >= 0) {
        const card = p.judgeCards[inJudge] as ICard;
        p.judgeCards.splice(inJudge, 1);
        this.moveCardToDiscard(card);
      }
    }
  }

  // ─────────────────────────── 技能钩子（框架已就位，实现随技能批次接入） ───────────────────────────

  private async hookPhaseStart(playerId: string, phase: IGameState['currentTurnPhase']): Promise<void> {
    const p = getPlayer(this.state, playerId);
    if (!p.alive || !p.character) return;
    for (const def of this.skillMgr.collect(this, p, 'phase_start', { phase })) {
      await this.skillMgr.tryTrigger(this, p, def, { phase });
    }
  }

  private async hookPhaseEnd(playerId: string, phase: IGameState['currentTurnPhase']): Promise<void> {
    const p = getPlayer(this.state, playerId);
    if (!p.alive || !p.character) return;
    for (const def of this.skillMgr.collect(this, p, 'phase_end', { phase })) {
      await this.skillMgr.tryTrigger(this, p, def, { phase });
    }
  }

  private async hookTurnStart(playerId: string): Promise<void> {
    const p = getPlayer(this.state, playerId);
    for (const def of this.skillMgr.collect(this, p, 'turn_start', {})) {
      await this.skillMgr.tryTrigger(this, p, def, {});
    }
  }

  private async hookTurnEnd(playerId: string): Promise<void> {
    const p = getPlayer(this.state, playerId);
    for (const def of this.skillMgr.collect(this, p, 'turn_end', {})) {
      await this.skillMgr.tryTrigger(this, p, def, {});
    }
  }

  private async hookUseCard(playerId: string, card: ICard): Promise<void> {
    const p = getPlayer(this.state, playerId);
    if (card.cardType === 'jinang') p.jinangPlayedThisTurn = true; // 邱锦鲤·鸽子王：锦囊=技能牌
    for (const def of this.skillMgr.collect(this, p, 'use_card', { card })) {
      await this.skillMgr.tryTrigger(this, p, def, { card });
    }
  }

  private async hookBecomeTarget(targetId: string, card: ICard, sourceId: string): Promise<boolean> {
    const target = getPlayer(this.state, targetId);
    const ctx: Omit<SkillContext, 'player' | 'host'> = { card, sourceId, cancelled: false };
    for (const def of this.skillMgr.collect(this, target, 'become_target', ctx)) {
      await this.skillMgr.tryTrigger(this, target, def, ctx);
      if (ctx.cancelled) return true; // 技能取消了对该目标的效果（可钦董·理解能力0分）
    }
    return false;
  }

  /** 出杀指定目标后（攻击者技能：阿花·男人只有挂在墙上才会老实） */
  private async hookShaTargeted(attacker: IPlayer, target: IPlayer): Promise<void> {
    const ctx: Omit<SkillContext, 'player' | 'host'> = { targetId: target.playerId };
    for (const def of this.skillMgr.collect(this, attacker, 'sha_target', ctx)) {
      await this.skillMgr.tryTrigger(this, attacker, def, ctx);
    }
  }

  /** 回合外他人出牌时的反制钩子（Ceng德忠·杠精本杠）；返回 true 表示该牌被反制 */
  private async hookCounterCard(userId: string, card: ICard): Promise<boolean> {
    const ctx: Omit<SkillContext, 'player' | 'host'> = { card, cancelled: false };
    for (const p of this.state.players) {
      if (!p.alive || p.playerId === userId || p.playerId === this.state.currentPlayerId) continue;
      for (const def of this.skillMgr.collect(this, p, 'counter_card', ctx)) {
        await this.skillMgr.tryTrigger(this, p, def, ctx);
        if (ctx.cancelled) return true;
      }
    }
    return false;
  }

  private async hookDamageModify(
    sourceId: string | null,
    targetId: string,
    amount: number,
    opts: DamageOptions,
  ): Promise<DamageResult> {
    const target = getPlayer(this.state, targetId);
    const result: DamageResult = { amount, immune: false };
    // 仁王盾：黑色杀免疫（青釭剑无视防具）
    const weapon = sourceId ? getPlayer(this.state, sourceId).equipmentCards.find((c) => c.subType === 'weapon') : null;
    const ignoreArmor = weapon?.name === '青釭剑';
    if (opts.isBlackSha && !ignoreArmor) {
      const renwang = target.equipmentCards.find((c) => c.name === '仁王盾');
      if (renwang) {
        result.amount = 0;
        result.immune = true;
        result.reason = '仁王盾（黑色杀免疫）';
      }
    }
    const ctx: Omit<SkillContext, 'player'> = { sourceId, targetId, amount, damageOpts: opts, result };
    for (const def of this.skillMgr.collect(this, target, 'damage_modify', ctx)) {
      await this.skillMgr.tryTrigger(this, target, def, ctx);
      if (result.immune) break;
    }
    return result;
  }

  private async hookDamaged(sourceId: string | null, targetId: string, amount: number): Promise<void> {
    const target = getPlayer(this.state, targetId);
    for (const def of this.skillMgr.collect(this, target, 'damaged', { sourceId, targetId, amount })) {
      await this.skillMgr.tryTrigger(this, target, def, { sourceId, targetId, amount });
    }
  }

  private async hookDying(playerId: string): Promise<void> {
    const p = getPlayer(this.state, playerId);
    for (const def of this.skillMgr.collect(this, p, 'dying', { targetId: playerId })) {
      await this.skillMgr.tryTrigger(this, p, def, { targetId: playerId });
    }
  }

  private async hookJudgeResult(playerId: string, judgeCard: ICard, purpose: string): Promise<void> {
    const p = getPlayer(this.state, playerId);
    for (const def of this.skillMgr.collect(this, p, 'judge_result', { judgeCard, judgePurpose: purpose })) {
      await this.skillMgr.tryTrigger(this, p, def, { judgeCard, judgePurpose: purpose });
    }
  }

  private async hookKill(killerId: string | null, victimId: string): Promise<void> {
    if (!killerId) return;
    const killer = getPlayer(this.state, killerId);
    for (const def of this.skillMgr.collect(this, killer, 'kill', { killerId, victimId })) {
      await this.skillMgr.tryTrigger(this, killer, def, { killerId, victimId });
    }
  }

  /** 出牌阶段主动技能（玩家直接点技能图标发动） */
  private async resolveActiveSkill(pid: string, act: Extract<PlayerAction, { type: 'use_skill' }>): Promise<void> {
    const p = getPlayer(this.state, pid);
    const def = SKILL_REGISTRY.get(act.skillId);
    if (!def || !def.phases.includes('play')) {
      this.announce('无效技能');
      return;
    }
    await this.skillMgr.tryTrigger(this, p, def, { phase: 'play' });
  }
}
