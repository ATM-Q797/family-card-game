/**
 * 技能注册表。
 *
 * 全部 22 个技能在此注册（skillId 与 characters.generated.ts 一致）。
 * 已实现 6 个（批次 1），其余 16 个按批次接入（见文件尾 TODO）。
 */
import { isRedSuit } from '../../data/Enums';
import type { IPlayer } from '../../data/Interfaces';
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

/**
 * TODO 剩余 16 个技能（批次 2+）：
 *  可钦董_s1 理解能力0分（被技能牌指定判定）      可钦董_s2 烤肠真好吃（弃红回血）
 *  Ceng德忠_s1 杠精本杠（相同牌反制）            Ceng德忠_s2 嘴臭大王（全场判定弃牌）
 *  晓婷_s1 一个巴掌一颗糖（自伤判定）            晓婷_s2 我家JW会帮我（回合末展示锦囊打出）
 *  梅梅_s1 共产主义战士（改抽他人手牌）          梅梅_s2 新闻学大佬（任意牌+质疑）
 *  梅梅_s3 刘氏家族（弃牌可给可钦董）            小彩彩_s1 真性情（杀闪互转）
 *  小彩彩_s2 女汉子（濒死判定回血）              阿花_s1 发癫（猜颜色判定）
 *  阿花_s2 男人只有挂在墙上才会老实（打男性摸/弃） 曾大_s1 品如的衣服（移装备）
 *  曾大_s2 油腻先生（红桃抵消伤害）              曾大_s3 曾氏家族（限定技）
 */
export const SKILL_REGISTRY: ReadonlyMap<string, SkillDefinition> = new Map(
  [qiujinliS1, ziqiS1, ziqiS2, dajuS1, dajuS2, qiujinliS2].map((s) => [s.skillId, s]),
);
