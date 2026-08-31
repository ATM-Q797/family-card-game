/**
 * 家人牌 · 共享类型定义（枚举）
 * 全部使用字符串字面量联合类型（数据友好、strict 下类型安全）。
 */

/** 身份类型 */
export type IdentityType = 'lord' | 'loyalist' | 'rebel' | 'spy';

/** 阵营（胜负判定与奖惩依据） */
export type CampType = 'loyalist' | 'rebel' | 'neutral';

/** 卡牌大类 */
export type CardType = 'basic' | 'jinang' | 'equipment';

/** 基本牌子类型 */
export type BasicCardSubType = 'sha' | 'shan' | 'tao';

/** 锦囊牌子类型（含非延时与延时） */
export type JinangCardSubType =
  | 'nanman' // 南蛮入侵（非延时）
  | 'wanjian' // 万箭齐发（非延时）
  | 'taoyuan' // 桃园结义（非延时）
  | 'wugu' // 五谷丰登（非延时）
  | 'wuzhong' // 无中生有（非延时）
  | 'shunshou' // 顺手牵羊（非延时）
  | 'guochai' // 过河拆桥（非延时）
  | 'juedou' // 决斗（非延时）
  | 'wuxie' // 无懈可击（非延时）
  | 'le' // 乐不思蜀（延时）
  | 'bingliang' // 兵粮寸断（延时）
  | 'shandian'; // 闪电（延时）

/** 装备牌子类型 */
export type EquipmentCardSubType = 'weapon' | 'armor' | 'defensive_horse' | 'offensive_horse';

/** 全部卡牌子类型 */
export type CardSubType = BasicCardSubType | JinangCardSubType | EquipmentCardSubType;

/** 花色 */
export type CardSuit = 'spade' | 'heart' | 'club' | 'diamond';

/** 卡牌所在区域 */
export type CardLocation = 'deck' | 'discard' | 'hand' | 'equipment' | 'judge' | 'processing';

/** 回合阶段（固定 6 阶段，依次执行） */
export type TurnPhase = 'prepare' | 'judge' | 'draw' | 'play' | 'discard' | 'end';

/** 技能触发方式 */
export type SkillTriggerType = 'active' | 'passive';

/** 技能触发时机（阶段 / 场景） */
export type SkillPhase =
  | 'prepare' // 准备阶段
  | 'judge' // 判定阶段
  | 'draw' // 摸牌阶段
  | 'play' // 出牌阶段
  | 'discard' // 弃牌阶段
  | 'end' // 回合结束阶段
  | 'dying' // 濒死
  | 'damage' // 造成伤害时
  | 'damaged' // 受到伤害时
  | 'use_card' // 使用卡牌时
  | 'become_target' // 被指定为目标时
  | 'judge_result' // 判定结果产生时
  | 'death' // 死亡时
  | 'sha_target' // 出杀指定目标后（攻击者技能）
  | 'counter_card'; // 回合外他人出牌时（反制）

/** 延时锦囊子类型集合 */
export const DELAYED_CARD_SUB_TYPES: ReadonlySet<JinangCardSubType> = new Set(['le', 'bingliang', 'shandian']);

/** 是否红色牌（红桃 / 方块） */
export function isRedSuit(suit: CardSuit): boolean {
  return suit === 'heart' || suit === 'diamond';
}

/** 是否黑色牌（黑桃 / 梅花） */
export function isBlackSuit(suit: CardSuit): boolean {
  return suit === 'spade' || suit === 'club';
}

/** 花色显示符号 */
export const SUIT_SYMBOL: Record<CardSuit, string> = {
  spade: '♠',
  heart: '♥',
  club: '♣',
  diamond: '♦',
};

/** 点数显示文本（1→A, 11→J, 12→Q, 13→K） */
export function numberToText(n: number): string {
  if (n === 1) return 'A';
  if (n === 11) return 'J';
  if (n === 12) return 'Q';
  if (n === 13) return 'K';
  return String(n);
}
