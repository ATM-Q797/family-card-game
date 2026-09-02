/**
 * 技能注册表。
 *
 * 全部 22 个技能在此注册（skillId 与 characters.generated.ts 一致）。
 * 已实现 6 个（批次 1），其余 16 个按批次接入（见文件尾 TODO）。
 */
import { isRedSuit } from '../../data/Enums';
import type { IPlayer } from '../../data/Interfaces';
import { ccwOrder } from '../state';
import { DECLINE_OPTION } from '../prompts';
import { playerHasSkill, type SkillContext, type SkillDefinition } from './SkillManager';

function skillOf(player: IPlayer, skillId: string) {
  return player.character?.skills.find((s) => s.skillId === skillId);
}

/** 标记本回合已用一次（"每回合限一次"类技能） */
function markUsed(player: IPlayer, skillId: string): void {
  const s = skillOf(player, skillId);
  if (s) s.timesUsedThisTurn += 1;
}

/** 是否本回合未用过该技能 */
function notUsedThisTurn(player: IPlayer, skillId: string): boolean {
  const s = skillOf(player, skillId);
  return !s || s.timesUsedThisTurn === 0;
}

// ─────────────────────────── 批次 1：被动防御 / 阶段判定类 ───────────────────────────

/** 邱锦鲤_s1 脚底抹油（被动）：血量为 1 点时免疫基础牌的攻击伤害 */
const qiujinliS1: SkillDefinition = {
  skillId: 'qiujinli_s1',
  name: '脚底抹油',
  triggerType: 'passive',
  phases: ['damage'],
  canTrigger: (ctx) => ctx.player.hpCurrent === 1 && ctx.damageOpts?.isBasic === true,
  execute: (ctx) => {
    if (ctx.result) {
      ctx.result.immune = true;
      ctx.result.reason = '脚底抹油（1血免疫基础牌伤害）';
    }
    ctx.host?.announce(`${ctx.player.playerName} 触发【脚底抹油】，免疫基础牌伤害`);
  },
};

/** 子琪_s1 我只爱纸片人老婆（被动）：女性角色的普通攻击对你无效 */
const ziqiS1: SkillDefinition = {
  skillId: 'ziqi_s1',
  name: '我只爱纸片人老婆',
  triggerType: 'passive',
  phases: ['damage'],
  canTrigger: (ctx) => {
    if (!ctx.sourceId || !ctx.damageOpts?.isNormalAttack) return false;
    const source = ctx.host?.state.players.find((p) => p.playerId === ctx.sourceId);
    return source?.character?.gender === 'female';
  },
  execute: (ctx) => {
    if (ctx.result) {
      ctx.result.immune = true;
      ctx.result.reason = '我只爱纸片人老婆（女性普通攻击无效）';
    }
    ctx.host?.announce(`${ctx.player.playerName} 的【我只爱纸片人老婆】生效，免疫女性角色普通攻击`);
  },
};

/** 子琪_s2 加特林输出（主动·出牌阶段）：判定红桃则本回合可出任意张杀 */
const ziqiS2: SkillDefinition = {
  skillId: 'ziqi_s2',
  name: '加特林输出',
  triggerType: 'active',
  phases: ['play'],
  canTrigger: (ctx) => ctx.phase === 'play' && notUsedThisTurn(ctx.player, 'ziqi_s2'),
  async execute(ctx) {
    const host = ctx.host;
    if (!host) return;
    markUsed(ctx.player, 'ziqi_s2');
    const judge = await host.judge(ctx.player.playerId, '加特林输出');
    if (judge && isRedSuit(judge.suit)) {
      ctx.player.unlimitedSha = true;
      host.announce(`${ctx.player.playerName} 的【加特林输出】判定为红桃，本回合出杀无次数限制`);
    } else {
      host.announce(`${ctx.player.playerName} 的【加特林输出】判定失败（非红桃）`);
    }
  },
};

/** 大橘_s1 股神附体（主动·摸牌阶段）：判定红桃摸 4 张，黑桃跳过摸牌 */
const dajuS1: SkillDefinition = {
  skillId: 'daju_s1',
  name: '股神附体',
  triggerType: 'active',
  phases: ['draw'],
  canTrigger: (ctx) => ctx.phase === 'draw' && notUsedThisTurn(ctx.player, 'daju_s1'),
  async execute(ctx) {
    const host = ctx.host;
    if (!host) return;
    markUsed(ctx.player, 'daju_s1');
    ctx.player.skipDrawPhase = true; // 替换默认摸牌
    const judge = await host.judge(ctx.player.playerId, '股神附体');
    if (judge && isRedSuit(judge.suit)) {
      host.announce(`${ctx.player.playerName} 的【股神附体】判定为红桃，摸 4 张牌`);
      await host.drawCards(ctx.player.playerId, 4);
    } else {
      host.announce(`${ctx.player.playerName} 的【股神附体】判定为黑桃，跳过摸牌阶段`);
    }
  },
};

/** 大橘_s2 养生大师（被动·回合结束）：本回合未造成伤害则判定，红桃摸 1 张 */
const dajuS2: SkillDefinition = {
  skillId: 'daju_s2',
  name: '养生大师',
  triggerType: 'passive',
  phases: ['end'],
  canTrigger: (ctx) => ctx.phase === 'end' && !ctx.player.damageDealtThisTurn,
  async execute(ctx) {
    const host = ctx.host;
    if (!host) return;
    const judge = await host.judge(ctx.player.playerId, '养生大师');
    if (judge && isRedSuit(judge.suit)) {
      host.announce(`${ctx.player.playerName} 的【养生大师】判定为红桃，摸 1 张牌`);
      await host.drawCards(ctx.player.playerId, 1);
    } else {
      host.announce(`${ctx.player.playerName} 的【养生大师】判定失败（非红桃）`);
    }
  },
};

/** 邱锦鲤_s2 鸽子王（被动·弃牌阶段）：本回合未使用锦囊则跳过弃牌阶段 */
const qiujinliS2: SkillDefinition = {
  skillId: 'qiujinli_s2',
  name: '鸽子王',
  triggerType: 'passive',
  phases: ['discard'],
  canTrigger: (ctx) => ctx.phase === 'discard' && !ctx.player.jinangPlayedThisTurn,
  execute: (ctx) => {
    ctx.player.skipDiscardPhase = true;
    ctx.host?.announce(`${ctx.player.playerName} 的【鸽子王】触发，跳过弃牌阶段`);
  },
};

// ─────────────────────────── 批次 2：主动技能（交互类） ───────────────────────────

/** 可钦董_s2 烤肠真好吃（主动·出牌阶段）：弃一张红色牌，恢复一点血量（每回合一次） */
const keqindongS2: SkillDefinition = {
  skillId: 'keqindong_s2',
  name: '烤肠真好吃',
  triggerType: 'active',
  phases: ['play'],
  canTrigger: (ctx) =>
    ctx.phase === 'play' && notUsedThisTurn(ctx.player, 'keqindong_s2') && ctx.player.handCards.some((c) => isRedSuit(c.suit)),
  async execute(ctx) {
    const host = ctx.host;
    if (!host) return;
    markUsed(ctx.player, 'keqindong_s2');
    const redCards = ctx.player.handCards.filter((c) => isRedSuit(c.suit));
    const pick = await host.request({
      requestId: `skill_${ctx.player.playerId}_${Date.now()}`,
      playerId: ctx.player.playerId,
      kind: 'choose_cards',
      text: '【烤肠真好吃】弃置一张红色牌，回复一点体力',
      cardChoices: redCards.map((c) => c.cardId),
      deadlineMs: 20_000,
      onTimeout: 'decline',
    });
    if (pick.type === 'choose_cards' && pick.cardIds[0] && redCards.some((c) => c.cardId === pick.cardIds[0])) {
      host.discardCards(ctx.player.playerId, [pick.cardIds[0] as string]);
      host.heal(ctx.player.playerId, 1);
      host.announce(`${ctx.player.playerName} 发动【烤肠真好吃】，回复 1 点体力`);
    }
  },
};

/** 晓婷_s1 一个巴掌一颗糖（主动·出牌阶段）：扣自己 1 血判定，红桃回2/方块摸2/黑桃弃牌/梅花再扣1 */
const xiaotingS1: SkillDefinition = {
  skillId: 'xiaoting_s1',
  name: '一个巴掌一颗糖',
  triggerType: 'active',
  phases: ['play'],
  canTrigger: (ctx) => ctx.phase === 'play',
  async execute(ctx) {
    const host = ctx.host;
    const p = ctx.player;
    if (!host) return;
    host.announce(`${p.playerName} 发动【一个巴掌一颗糖】，扣自己一点血`);
    await host.dealDamage(p.playerId, p.playerId, 1, {});
    if (!p.alive) return;
    const judge = await host.judge(p.playerId, '一个巴掌一颗糖');
    switch (judge?.suit) {
      case 'heart':
        host.heal(p.playerId, 2);
        break;
      case 'diamond':
        await host.drawCards(p.playerId, 2);
        break;
      case 'spade': {
        const others = host.state.players.filter((x) => x.alive && x.handCards.length > 0);
        if (others.length > 0) {
          const pick = await host.request({
            requestId: `skill_${p.playerId}_${Date.now()}`,
            playerId: p.playerId,
            kind: 'choose_player',
            text: '【一个巴掌一颗糖】判定黑桃：选择一名玩家弃置其一张手牌',
            playerChoices: others.map((x) => x.playerId),
            deadlineMs: 20_000,
            onTimeout: 'decline',
          });
          const target =
            pick.type === 'choose_player'
              ? host.state.players.find((x) => x.playerId === pick.playerId && x.alive && x.handCards.length > 0)
              : undefined;
          if (target) {
            const card = host.pickRandom(target.handCards);
            if (card) {
              target.handCards.splice(target.handCards.indexOf(card), 1);
              host.moveCardToDiscard(card);
              host.announce(`${target.playerName} 的一张手牌被弃置`);
            }
          }
        }
        break;
      }
      case 'club':
        host.announce(`${p.playerName} 判定为梅花，再扣一点血`);
        await host.dealDamage(p.playerId, p.playerId, 1, {});
        break;
    }
  },
};

/** 曾大_s1 你怎么穿着品如的衣服？（主动·出牌阶段）：弃1牌，将一名玩家一个装备移到另一名玩家装备区 */
const zengdaS1: SkillDefinition = {
  skillId: 'zengda_s1',
  name: '你怎么穿着品如的衣服？',
  triggerType: 'active',
  phases: ['play'],
  canTrigger: (ctx) =>
    ctx.phase === 'play' &&
    (ctx.host?.state.players.some(
      (p) => p.alive && p.playerId !== ctx.player.playerId && p.equipmentCards.length > 0,
    ) ??
      false),
  async execute(ctx) {
    const host = ctx.host;
    if (!host) return;
    const p = ctx.player;
    const srcChoices = host.state.players.filter(
      (x) => x.alive && x.playerId !== p.playerId && x.equipmentCards.length > 0,
    );
    if (srcChoices.length === 0) return;
    const srcPick = await host.request({
      requestId: `skill_${p.playerId}_${Date.now()}`,
      playerId: p.playerId,
      kind: 'choose_player',
      text: '【品如的衣服】选择一名有装备的玩家',
      playerChoices: srcChoices.map((x) => x.playerId),
      deadlineMs: 20_000,
      onTimeout: 'decline',
    });
    const src = srcPick.type === 'choose_player' ? host.state.players.find((x) => x.playerId === srcPick.playerId) : undefined;
    if (!src || src.equipmentCards.length === 0) return;
    const equipPick = await host.request({
      requestId: `skill_${p.playerId}_${Date.now()}_2`,
      playerId: p.playerId,
      kind: 'choose_cards',
      text: `选择要移动的装备（${src.playerName}）`,
      cardChoices: src.equipmentCards.map((c) => c.cardId),
      deadlineMs: 20_000,
      onTimeout: 'decline',
    });
    const eq = equipPick.type === 'choose_cards' ? src.equipmentCards.find((c) => c.cardId === equipPick.cardIds[0]) : undefined;
    if (!eq) return;
    const destChoices = host.state.players.filter((x) => x.alive && x.playerId !== src.playerId);
    if (destChoices.length === 0) return;
    const destPick = await host.request({
      requestId: `skill_${p.playerId}_${Date.now()}_3`,
      playerId: p.playerId,
      kind: 'choose_player',
      text: `选择装备移到的玩家`,
      playerChoices: destChoices.map((x) => x.playerId),
      deadlineMs: 20_000,
      onTimeout: 'decline',
    });
    const dest = destPick.type === 'choose_player' ? host.state.players.find((x) => x.playerId === destPick.playerId) : undefined;
    if (!dest || dest.playerId === src.playerId) return;
    src.equipmentCards.splice(src.equipmentCards.indexOf(eq), 1);
    const replaced = dest.equipmentCards.find((c) => c.subType === eq.subType);
    if (replaced) {
      dest.equipmentCards.splice(dest.equipmentCards.indexOf(replaced), 1);
      host.moveCardToDiscard(replaced);
    }
    eq.location = 'equipment';
    eq.ownerPlayerId = dest.playerId;
    dest.equipmentCards.push(eq);
    // 重算诸葛连弩状态
    src.unlimitedSha = src.equipmentCards.some((c) => c.name === '诸葛连弩');
    dest.unlimitedSha = dest.equipmentCards.some((c) => c.name === '诸葛连弩');
    host.announce(`${p.playerName} 将 ${src.playerName} 的【${eq.name}】移动到 ${dest.playerName} 的装备区`);
  },
};

/** 曾大_s2 油腻先生（主动·受伤时）：用红桃牌抵消受到的一次伤害 */
const zengdaS2: SkillDefinition = {
  skillId: 'zengda_s2',
  name: '油腻先生',
  triggerType: 'active',
  phases: ['damage'],
  canTrigger: (ctx) =>
    ctx.sourceId != null && ctx.result !== undefined && !ctx.result.immune && ctx.player.handCards.some((c) => c.suit === 'heart'),
  async execute(ctx) {
    const host = ctx.host;
    if (!host || !ctx.result) return;
    const heartCards = ctx.player.handCards.filter((c) => c.suit === 'heart');
    if (heartCards.length === 0) return;
    const pick = await host.request({
      requestId: `skill_${ctx.player.playerId}_${Date.now()}`,
      playerId: ctx.player.playerId,
      kind: 'skill_choice',
      text: `【油腻先生】用一张红桃牌抵消受到的伤害？`,
      options: [
        ...heartCards.map((c) => ({ id: `use:${c.cardId}`, text: `打出【${c.name}】`, cardId: c.cardId })),
        DECLINE_OPTION,
      ],
      deadlineMs: 20_000,
      onTimeout: 'decline',
    });
    if (pick.type === 'respond' && pick.option.startsWith('use:') && pick.option) {
      const cid = pick.option.slice(4);
      const card = ctx.player.handCards.find((c) => c.cardId === cid);
      if (card) {
        host.discardCards(ctx.player.playerId, [cid]);
        ctx.result.immune = true;
        ctx.result.reason = '油腻先生（红桃抵消）';
        host.announce(`${ctx.player.playerName} 用【${card.name}】抵消了伤害`);
      }
    }
  },
};

/** 小彩彩_s2 女汉子（主动·濒死）：判定红桃则恢复一点体力 */
const xiaocaicaiS2: SkillDefinition = {
  skillId: 'xiaocaicai_s2',
  name: '女汉子',
  triggerType: 'active',
  phases: ['dying'],
  canTrigger: (ctx) => ctx.player.hpCurrent <= 0,
  async execute(ctx) {
    const host = ctx.host;
    if (!host) return;
    const judge = await host.judge(ctx.player.playerId, '女汉子');
    if (judge && isRedSuit(judge.suit)) {
      host.heal(ctx.player.playerId, 1);
      host.announce(`${ctx.player.playerName} 的【女汉子】判定为红桃，恢复 1 点体力`);
    } else {
      host.announce(`${ctx.player.playerName} 的【女汉子】判定失败（非红桃）`);
    }
  },
};

/** Ceng德忠_s2 嘴臭大王（主动·出牌阶段）：所有人依次判定，梅花者弃置一张手牌 */
const cengdezhongS2: SkillDefinition = {
  skillId: 'cengdezhong_s2',
  name: '嘴臭大王',
  triggerType: 'active',
  phases: ['play'],
  canTrigger: (ctx) => ctx.phase === 'play',
  async execute(ctx) {
    const host = ctx.host;
    if (!host) return;
    for (const t of host.state.players) {
      if (!t.alive) continue;
      const judge = await host.judge(t.playerId, '嘴臭大王');
      if (judge && judge.suit === 'club' && t.handCards.length > 0) {
        const card = host.pickRandom(t.handCards);
        if (card) {
          t.handCards.splice(t.handCards.indexOf(card), 1);
          host.moveCardToDiscard(card);
          host.announce(`${t.playerName} 判定为梅花，弃置 1 张手牌`);
        }
      }
    }
  },
};

// ─────────────────────────── 批次 3：复杂交互技能 ───────────────────────────

/** 可钦董_s1 理解能力0分（被动·被锦囊指定）：判定红桃则无视该锦囊效果 */
const keqindongS1: SkillDefinition = {
  skillId: 'keqindong_s1',
  name: '理解能力0分',
  triggerType: 'passive',
  phases: ['become_target'],
  canTrigger: (ctx) => ctx.card?.cardType === 'jinang',
  async execute(ctx) {
    const host = ctx.host;
    if (!host) return;
    const judge = await host.judge(ctx.player.playerId, '理解能力0分');
    if (judge && isRedSuit(judge.suit)) {
      ctx.cancelled = true;
      host.announce(`${ctx.player.playerName} 的【理解能力0分】判定红桃，无视该锦囊效果`);
    }
  },
};

/** Ceng德忠_s1 杠精本杠（主动·回合外他人出牌）：打出相同牌使该牌无效 */
const cengdezhongS1: SkillDefinition = {
  skillId: 'cengdezhong_s1',
  name: '杠精本杠',
  triggerType: 'active',
  phases: ['counter_card'],
  canTrigger: (ctx) => {
    if (!ctx.card || ctx.card.cardType === 'equipment') return false; // 装备不反制
    if (ctx.host?.state.currentPlayerId === ctx.player.playerId) return false; // 仅回合外
    return ctx.player.handCards.some((c) => c.name === ctx.card!.name);
  },
  async execute(ctx) {
    const host = ctx.host;
    if (!host || !ctx.card) return;
    const same = ctx.player.handCards.find((c) => c.name === ctx.card!.name);
    if (!same) return;
    const pick = await host.request({
      requestId: `skill_${ctx.player.playerId}_${Date.now()}`,
      playerId: ctx.player.playerId,
      kind: 'skill_choice',
      text: `【杠精本杠】打出【${same.name}】使 ${ctx.card.name} 无效？`,
      options: [
        { id: 'use', text: `打出【${same.name}】` },
        DECLINE_OPTION,
      ],
      deadlineMs: 20_000,
      onTimeout: 'decline',
    });
    if (pick.type === 'respond' && pick.option === 'use') {
      host.discardCards(ctx.player.playerId, [same.cardId]);
      ctx.cancelled = true;
      host.announce(`${ctx.player.playerName} 打出【${same.name}】，使【${ctx.card.name}】无效（杠精本杠）`);
    }
  },
};

/** 晓婷_s2 我家JW会帮我（被动·回合结束）：展示牌堆顶一张，若为锦囊则打出 */
const xiaotingS2: SkillDefinition = {
  skillId: 'xiaoting_s2',
  name: '我家JW会帮我',
  triggerType: 'passive',
  phases: ['end'],
  canTrigger: (ctx) => ctx.phase === 'end',
  async execute(ctx) {
    const host = ctx.host;
    const p = ctx.player;
    if (!host) return;
    const c = host.revealTopCard();
    if (!c) return;
    host.announce(`${p.playerName} 的【我家JW会帮我】展示牌堆顶【${c.name}】`);
    if (c.cardType !== 'jinang') {
      host.moveCardToDiscard(c);
      return;
    }
    // 加入手牌并打出
    c.location = 'hand';
    c.ownerPlayerId = p.playerId;
    p.handCards.push(c);
    const alive = host.state.players.filter((x) => x.alive);
    const autoTarget: string[] = ['nanman', 'wanjian', 'taoyuan', 'wugu', 'wuzhong', 'tao'];
    if (autoTarget.some((t) => t === c.subType)) {
      await host.useCard(p.playerId, c.cardId, []);
    } else if (alive.length > 0) {
      const pick = await host.request({
        requestId: `skill_${p.playerId}_${Date.now()}`,
        playerId: p.playerId,
        kind: 'choose_player',
        text: `【我家JW会帮我】选择【${c.name}】的目标`,
        playerChoices: alive.map((x) => x.playerId),
        deadlineMs: 20_000,
        onTimeout: 'decline',
      });
      if (pick.type === 'choose_player') {
        await host.useCard(p.playerId, c.cardId, [pick.playerId]);
      } else {
        host.moveCardToDiscard(c);
      }
    } else {
      host.moveCardToDiscard(c);
    }
  },
};

/** 梅梅_s1 共产主义战士（主动·摸牌阶段）：不摸牌，改抽 3 名玩家各 1 张手牌，然后弃 1 张 */
const meimeiS1: SkillDefinition = {
  skillId: 'meimei_s1',
  name: '共产主义战士',
  triggerType: 'active',
  phases: ['draw'],
  canTrigger: (ctx) =>
    ctx.phase === 'draw' &&
    notUsedThisTurn(ctx.player, 'meimei_s1') &&
    ctx.host!.state.players.filter((x) => x.alive && x.playerId !== ctx.player.playerId && x.handCards.length > 0).length >= 3,
  async execute(ctx) {
    const host = ctx.host;
    const p = ctx.player;
    if (!host) return;
    markUsed(p, 'meimei_s1');
    p.skipDrawPhase = true;
    host.announce(`${p.playerName} 发动【共产主义战士】，不摸牌，改抽他人手牌`);
    const options = host.state.players.filter(
      (x) => x.alive && x.playerId !== p.playerId && x.handCards.length > 0,
    );
    const taken: string[] = [];
    for (let i = 0; i < 3 && options.length > 0; i++) {
      const pick = await host.request({
        requestId: `skill_${p.playerId}_${Date.now()}_${i}`,
        playerId: p.playerId,
        kind: 'choose_player',
        text: `【共产主义战士】选择第 ${i + 1} 名玩家抽取手牌（剩余 ${options.length} 可选）`,
        playerChoices: options.map((x) => x.playerId),
        deadlineMs: 20_000,
        onTimeout: 'decline',
      });
      if (pick.type !== 'choose_player') break;
      const src = host.state.players.find(
        (x) => x.playerId === pick.playerId && x.alive && x.handCards.length > 0,
      );
      if (!src) continue;
      const card = host.pickRandom(src.handCards);
      if (card) {
        src.handCards.splice(src.handCards.indexOf(card), 1);
        card.location = 'hand';
        card.ownerPlayerId = p.playerId;
        p.handCards.push(card);
        taken.push(card.cardId);
        host.announce(`${p.playerName} 抽取了 ${src.playerName} 的 1 张手牌`);
      }
      options.splice(options.indexOf(src), 1);
    }
    if (taken.length === 0) return;
    // 弃 1 张（刘氏家族：可钦董在场时可选择给他）
    const keqindong = host.state.players.find((x) => x.alive && x.character?.characterId === 'keqindong');
    const giveAway = keqindong && playerHasSkill(p, 'meimei_s3');
    const pickCard = await host.request({
      requestId: `skill_${p.playerId}_${Date.now()}_discard`,
      playerId: p.playerId,
      kind: 'choose_cards',
      text: giveAway ? `【共产主义战士】选择弃置 1 张牌，或交给 ${keqindong.playerName}（刘氏家族）` : `【共产主义战士】选择弃置 1 张牌`,
      cardChoices: taken,
      deadlineMs: 20_000,
      onTimeout: 'decline',
    });
    if (pickCard.type !== 'choose_cards' || !pickCard.cardIds[0]) return;
    const cid = pickCard.cardIds[0];
    const card = p.handCards.find((c) => c.cardId === cid);
    if (!card) return;
    if (giveAway) {
      const givePick = await host.request({
        requestId: `skill_${p.playerId}_${Date.now()}_give`,
        playerId: p.playerId,
        kind: 'skill_choice',
        text: `将【${card.name}】交给 ${keqindong.playerName}（刘氏家族）还是弃置？`,
        options: [
          { id: 'give', text: `交给 ${keqindong.playerName}` },
          { id: 'discard', text: '弃置' },
        ],
        deadlineMs: 20_000,
        onTimeout: 'decline',
      });
      if (givePick.type === 'respond' && givePick.option === 'give') {
        p.handCards.splice(p.handCards.indexOf(card), 1);
        card.location = 'hand';
        card.ownerPlayerId = keqindong.playerId;
        keqindong.handCards.push(card);
        host.announce(`${p.playerName} 将【${card.name}】交给 ${keqindong.playerName}（刘氏家族）`);
        return;
      }
    }
    host.discardCards(p.playerId, [cid]);
    host.announce(`${p.playerName} 弃置了 1 张牌`);
  },
};

/** 梅梅_s2 新闻学大佬（主动·出牌阶段）：手牌不展示当任意牌使用，其他角色可质疑 */
const meimeiS2: SkillDefinition = {
  skillId: 'meimei_s2',
  name: '新闻学大佬',
  triggerType: 'active',
  phases: ['play'],
  canTrigger: (ctx) => ctx.phase === 'play' && ctx.player.handCards.length > 0,
  async execute(ctx) {
    const host = ctx.host;
    const p = ctx.player;
    if (!host) return;
    const pick = await host.request({
      requestId: `skill_${p.playerId}_${Date.now()}`,
      playerId: p.playerId,
      kind: 'choose_cards',
      text: '【新闻学大佬】选择一张手牌，不展示当任意牌使用',
      cardChoices: p.handCards.map((c) => c.cardId),
      deadlineMs: 20_000,
      onTimeout: 'decline',
    });
    if (pick.type !== 'choose_cards' || !pick.cardIds[0]) return;
    const card = p.handCards.find((c) => c.cardId === pick.cardIds[0]);
    if (!card) return;
    // 声明为任意牌
    const DECLARATIONS = [
      ['sha', '杀', 'basic'],
      ['shan', '闪', 'basic'],
      ['tao', '桃', 'basic'],
      ['nanman', '南蛮入侵', 'jinang'],
      ['wanjian', '万箭齐发', 'jinang'],
      ['wuzhong', '无中生有', 'jinang'],
      ['shunshou', '顺手牵羊', 'jinang'],
      ['guochai', '过河拆桥', 'jinang'],
      ['juedou', '决斗', 'jinang'],
      ['taoyuan', '桃园结义', 'jinang'],
      ['wugu', '五谷丰登', 'jinang'],
      ['le', '乐不思蜀', 'jinang'],
      ['bingliang', '兵粮寸断', 'jinang'],
      ['shandian', '闪电', 'jinang'],
    ] as const;
    const declPick = await host.request({
      requestId: `skill_${p.playerId}_${Date.now()}_2`,
      playerId: p.playerId,
      kind: 'skill_choice',
      text: `【新闻学大佬】声明【${card.name}】为哪张牌？`,
      options: [
        ...DECLARATIONS.map(([id, name]) => ({ id, text: name })),
        DECLINE_OPTION,
      ],
      deadlineMs: 20_000,
      onTimeout: 'decline',
    });
    if (declPick.type !== 'respond' || !DECLARATIONS.some(([id]) => id === declPick.option)) return;
    const declared = declPick.option as string;
    // 质疑环节（逆时针，除梅梅外每人可质疑）
    let challenger: IPlayer | null = null;
    for (const t of ccwOrder(host.state, p.playerId)) {
      if (t.playerId === p.playerId || !t.alive) continue;
      const c2 = await host.request({
        requestId: `skill_${p.playerId}_${Date.now()}_3_${t.playerId}`,
        playerId: t.playerId,
        kind: 'skill_choice',
        text: `${p.playerName} 声称【${card.name}】是【${DECLARATIONS.find(([id]) => id === declared)?.[1]}】，是否质疑？`,
        options: [
          { id: 'challenge', text: '质疑' },
          { id: 'decline', text: '不质疑' },
        ],
        deadlineMs: 20_000,
        onTimeout: 'decline',
      });
      if (c2.type === 'respond' && c2.option === 'challenge') {
        challenger = t;
        break;
      }
    }
    if (challenger) {
      const truthful = card.subType === declared;
      if (truthful) {
        host.announce(`${challenger.playerName} 质疑失败（${p.playerName} 说的是真的），扣 1 点体力`);
        await host.dealDamage(p.playerId, challenger.playerId, 1, { isBasic: true });
      } else {
        host.announce(`${challenger.playerName} 质疑成功，摸 2 张牌；【${card.name}】作废`);
        await host.drawCards(challenger.playerId, 2);
        p.handCards.splice(p.handCards.indexOf(card), 1);
        host.moveCardToDiscard(card);
      }
      return;
    }
    // 无人质疑：视为打出该效果牌，且无法被无懈
    host.announce(`${p.playerName} 的【新闻学大佬】无人质疑，视为打出【${DECLARATIONS.find(([id]) => id === declared)?.[1]}】`);
    // 单目标牌需要选目标
    const singleTarget: string[] = ['sha', 'shunshou', 'guochai', 'juedou', 'le', 'bingliang', 'shandian'];
    let targets: string[] = [];
    if (singleTarget.includes(declared)) {
      const alive = host.state.players.filter((x) => x.alive && x.playerId !== p.playerId);
      if (alive.length === 0) return;
      const tPick = await host.request({
        requestId: `skill_${p.playerId}_${Date.now()}_t`,
        playerId: p.playerId,
        kind: 'choose_player',
        text: `选择【${DECLARATIONS.find(([id]) => id === declared)?.[1]}】的目标`,
        playerChoices: alive.map((x) => x.playerId),
        deadlineMs: 20_000,
        onTimeout: 'decline',
      });
      if (tPick.type !== 'choose_player') return;
      targets = [tPick.playerId];
    }
    // 把牌的类型临时改为声明的子类型（useCard 按 cardType/subType 解析）
    const realSubType = card.subType;
    const realCardType = card.cardType;
    const declaredEntry = DECLARATIONS.find(([id]) => id === declared);
    (card as { subType: string }).subType = declared;
    (card as { cardType: string }).cardType = declaredEntry?.[2] ?? realCardType;
    try {
      await host.useCard(p.playerId, card.cardId, targets, { skipWuxie: true });
    } finally {
      (card as { subType: string }).subType = realSubType;
      (card as { cardType: string }).cardType = realCardType;
    }
  },
};

/** 阿花_s1 发癫（主动·出牌阶段）：弃 1 牌，与 2 名角色依次判定猜颜色，先猜错者扣 1 血 */
const ahuaS1: SkillDefinition = {
  skillId: 'ahua_s1',
  name: '发癫',
  triggerType: 'active',
  phases: ['play'],
  canTrigger: (ctx) =>
    ctx.phase === 'play' &&
    ctx.player.handCards.length > 0 &&
    ctx.host!.state.players.filter((x) => x.alive && x.playerId !== ctx.player.playerId).length >= 2,
  async execute(ctx) {
    const host = ctx.host;
    const p = ctx.player;
    if (!host) return;
    const pickCard = await host.request({
      requestId: `skill_${p.playerId}_${Date.now()}`,
      playerId: p.playerId,
      kind: 'choose_cards',
      text: '【发癫】弃置 1 张手牌',
      cardChoices: p.handCards.map((c) => c.cardId),
      deadlineMs: 20_000,
      onTimeout: 'decline',
    });
    if (pickCard.type !== 'choose_cards' || !pickCard.cardIds[0]) return;
    host.discardCards(p.playerId, [pickCard.cardIds[0]]);
    const others = host.state.players.filter((x) => x.alive && x.playerId !== p.playerId);
    const picks: string[] = [];
    for (let i = 0; i < 2; i++) {
      const pick = await host.request({
        requestId: `skill_${p.playerId}_${Date.now()}_p${i}`,
        playerId: p.playerId,
        kind: 'choose_player',
        text: `【发癫】选择参与猜颜色的第 ${i + 1} 名角色`,
        playerChoices: others.filter((x) => !picks.includes(x.playerId)).map((x) => x.playerId),
        deadlineMs: 20_000,
        onTimeout: 'decline',
      });
      if (pick.type === 'choose_player') picks.push(pick.playerId);
      if (picks.length < i + 1) break;
    }
    if (picks.length < 2) return;
    const guessers: IPlayer[] = [p, ...picks.map((id) => host.state.players.find((x) => x.playerId === id)!).filter(Boolean)];
    const COLOR_OPTIONS = [
      { id: 'red', text: '猜红色' },
      { id: 'black', text: '猜黑色' },
    ];
    for (const g of guessers) {
      if (!g.alive) continue;
      const guess = await host.request({
        requestId: `skill_${p.playerId}_${Date.now()}_g_${g.playerId}`,
        playerId: g.playerId,
        kind: 'skill_choice',
        text: `【发癫】${g.playerName} 猜下一张判定牌的颜色`,
        options: COLOR_OPTIONS,
        deadlineMs: 20_000,
        onTimeout: 'decline',
      });
      if (guess.type !== 'respond' || (guess.option !== 'red' && guess.option !== 'black')) continue;
      const judge = await host.judge(g.playerId, '发癫');
      if (!judge) {
        host.announce(`${g.playerName} 无判定牌，跳过（发癫）`);
        continue;
      }
      const isRed = isRedSuit(judge.suit);
      const guessedRed = guess.option === 'red';
      const suitName = judge.suit === 'spade' ? '黑桃' : judge.suit === 'heart' ? '红桃' : judge.suit === 'club' ? '梅花' : '方块';
      const guessedName = guessedRed ? '红色' : '黑色';
      // 私密日志：判定花色仅猜色者本人可见（防止他人靠日志窃听花色流）
      host.announce(`${g.playerName} 的判定牌是【${suitName}】（发癫）`, { visibleTo: [g.playerId] });
      if (isRed === guessedRed) {
        // 公开日志：只报对错，不报花色
        host.announce(`${g.playerName} 猜对了（发癫）`);
        continue;
      }
      host.announce(`${g.playerName} 猜错了（TA 猜的是${guessedName}），扣 1 点体力（发癫）`);
      await host.dealDamage(p.playerId, g.playerId, 1, { isBasic: true, isNormalAttack: true });
      return; // 先猜错者扣血，流程结束
    }
  },
};

/** 阿花_s2 男人只有挂在墙上才会老实（主动·出杀指定男性后）：目标选择 你摸1 或 他弃1 */
const ahuaS2: SkillDefinition = {
  skillId: 'ahua_s2',
  name: '男人只有挂在墙上才会老实',
  triggerType: 'active',
  phases: ['sha_target'],
  canTrigger: (ctx) => {
    const target = ctx.host?.state.players.find((p) => p.playerId === ctx.targetId);
    return target?.character?.gender === 'male' && target.alive;
  },
  async execute(ctx) {
    const host = ctx.host;
    if (!host) return;
    const target = host.state.players.find((p) => p.playerId === ctx.targetId);
    if (!target?.alive) return;
    const pick = await host.request({
      requestId: `skill_${ctx.player.playerId}_${Date.now()}`,
      playerId: target.playerId,
      kind: 'skill_choice',
      text: `${ctx.player.playerName} 对你发动【男人只有挂在墙上才会老实】`,
      options: [
        { id: 'draw', text: '你摸 1 张牌' },
        { id: 'discard', text: `${ctx.player.playerName} 弃 1 张牌` },
      ],
      deadlineMs: 20_000,
      onTimeout: 'decline',
    });
    if (pick.type === 'respond' && pick.option === 'draw') {
      await host.drawCards(target.playerId, 1);
      host.announce(`${ctx.player.playerName} 的【男人只有挂在墙上才会老实】生效，${target.playerName} 选择摸 1 张牌`);
    } else if (pick.type === 'respond' && pick.option === 'discard') {
      const c = host.pickRandom(ctx.player.handCards);
      if (c) {
        host.discardCards(ctx.player.playerId, [c.cardId]);
        host.announce(`${ctx.player.playerName} 的【男人只有挂在墙上才会老实】生效，弃置了 1 张牌`);
      }
    }
  },
};

/**
 * TODO 剩余 0 个：真性情（小彩彩_s1）与 曾氏家族（曾大_s3）为引擎内联技能（交互点特殊，不走注册表）
 */
export const SKILL_REGISTRY: ReadonlyMap<string, SkillDefinition> = new Map(
  [
    qiujinliS1,
    ziqiS1,
    ziqiS2,
    dajuS1,
    dajuS2,
    qiujinliS2,
    keqindongS2,
    xiaotingS1,
    zengdaS1,
    zengdaS2,
    xiaocaicaiS2,
    cengdezhongS2,
    keqindongS1,
    cengdezhongS1,
    xiaotingS2,
    meimeiS1,
    meimeiS2,
    ahuaS1,
    ahuaS2,
  ].map((s) => [s.skillId, s]),
);
