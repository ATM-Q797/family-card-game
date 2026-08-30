/**
 * 技能注册表。
 *
 * 全部 22 个技能在此注册（skillId 与 characters.generated.ts 一致）。
 * 已实现 6 个（批次 1），其余 16 个按批次接入（见文件尾 TODO）。
 */
import { isRedSuit } from '../../data/Enums';
import type { IPlayer } from '../../data/Interfaces';
import { DECLINE_OPTION } from '../prompts';
import type { SkillContext, SkillDefinition } from './SkillManager';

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
    if (isRedSuit(judge.suit)) {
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
    if (isRedSuit(judge.suit)) {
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
    if (isRedSuit(judge.suit)) {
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
    switch (judge.suit) {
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
    if (isRedSuit(judge.suit)) {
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
      if (judge.suit === 'club' && t.handCards.length > 0) {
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

/**
 * TODO 剩余 10 个技能（批次 3）：
 *  可钦董_s1 理解能力0分（被技能牌指定判定）      Ceng德忠_s1 杠精本杠（相同牌反制）
 *  晓婷_s2 我家JW会帮我（回合末展示锦囊打出）      梅梅_s1 共产主义战士（改抽他人手牌）
 *  梅梅_s2 新闻学大佬（任意牌+质疑）             梅梅_s3 刘氏家族（弃牌可给可钦董）
 *  小彩彩_s1 真性情（杀闪互转）                 阿花_s1 发癫（猜颜色判定）
 *  阿花_s2 男人只有挂在墙上才会老实（打男性摸/弃） 曾大_s3 曾氏家族（限定技）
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
  ].map((s) => [s.skillId, s]),
);
