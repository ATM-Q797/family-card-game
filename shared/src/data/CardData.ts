/**
 * 家人牌 · 卡牌数据层
 * 静态配置来自 cards.generated.ts（由 tools/export.mjs 从 群家人卡牌.xlsx 生成，勿手改）。
 */
import { GENERATED_CARDS, type GeneratedCardSpec } from './cards.generated';
import type { ICard } from './Interfaces';
import { shuffle } from '../utils';

/** 由生成配置创建一张运行时实体牌 */
export function createCard(spec: GeneratedCardSpec): ICard {
  return {
    cardId: spec.cardId,
    name: spec.name,
    cardType: spec.cardType,
    subType: spec.subType,
    suit: spec.suit,
    number: spec.number,
    effectDesc: spec.effectDesc,
    range: spec.range,
    location: 'deck',
    ownerPlayerId: null,
  };
}

/** 全部卡牌静态配置 */
export function getAllCardSpecs(): readonly GeneratedCardSpec[] {
  return GENERATED_CARDS;
}

/** 创建完整牌堆（114 张，未洗牌） */
export function createFullDeck(): ICard[] {
  return GENERATED_CARDS.map(createCard);
}

/** 创建并洗好的牌堆（服务端注入随机源；默认 Math.random） */
export function createShuffledDeck(random: () => number = Math.random): ICard[] {
  return shuffle(createFullDeck(), random);
}

/** 按 cardId 查找静态配置（找不到返回 undefined） */
export function getCardSpecById(cardId: string): GeneratedCardSpec | undefined {
  return GENERATED_CARDS.find((c) => c.cardId === cardId);
}
