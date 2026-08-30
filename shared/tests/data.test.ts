/**
 * 数据层完整性测试
 * 验证：114 张牌（53 基本 / 41 锦囊 / 20 装备）、10 名角色 22 技能、身份池按人数分配。
 */
import { describe, expect, it } from 'vitest';
import {
  DELAYED_CARD_SUB_TYPES,
  createFullDeck,
  getAllCardSpecs,
  createShuffledDeck,
  getAllCharacters,
  getRandomCharacters,
  getIdentityPool,
  createShuffledIdentityPool,
  shuffle,
  generateRoomCode,
  clamp,
  isRedSuit,
  isBlackSuit,
} from '../src/index';

describe('卡牌数据（114 张）', () => {
  const specs = getAllCardSpecs();
  const deck = createFullDeck();

  it('总数为 114', () => {
    expect(specs).toHaveLength(114);
    expect(deck).toHaveLength(114);
  });

  it('类型分布：基本 53（杀30/闪15/桃8）、锦囊 41、装备 20', () => {
    const countByType = (t: string) => specs.filter((c) => c.cardType === t).length;
    expect(countByType('basic')).toBe(53);
    expect(countByType('jinang')).toBe(41);
    expect(countByType('equipment')).toBe(20);

    const countBySub = (s: string) => specs.filter((c) => c.subType === s).length;
    expect(countBySub('sha')).toBe(30);
    expect(countBySub('shan')).toBe(15);
    expect(countBySub('tao')).toBe(8);

    // 锦囊：非延时 34 + 延时 7
    const delayedCount = specs.filter(
      (c) => c.cardType === 'jinang' && DELAYED_CARD_SUB_TYPES.has(c.subType as never),
    ).length;
    expect(delayedCount).toBe(7);
    expect(countBySub('le')).toBe(3);
    expect(countBySub('bingliang')).toBe(2);
    expect(countBySub('shandian')).toBe(2);
    expect(countBySub('juedou')).toBe(5); // 旧项目缺失的决斗已补齐
  });

  it('装备分布：武器10 / 防具4 / +1马3 / -1马3，武器均有攻击范围', () => {
    const bySub = (s: string) => specs.filter((c) => c.subType === s);
    expect(bySub('weapon')).toHaveLength(10);
    expect(bySub('armor')).toHaveLength(4); // 八卦阵×2 + 仁王盾×2
    expect(bySub('defensive_horse')).toHaveLength(3);
    expect(bySub('offensive_horse')).toHaveLength(3);
    for (const w of bySub('weapon')) {
      expect(w.range, `${w.name} 应有攻击范围`).toBeDefined();
      expect(w.range).toBeGreaterThan(0);
    }
  });

  it('cardId 全局唯一，花色/点数合法', () => {
    const ids = specs.map((c) => c.cardId);
    expect(new Set(ids).size).toBe(114);
    for (const c of specs) {
      expect(['spade', 'heart', 'club', 'diamond']).toContain(c.suit);
      expect(c.number).toBeGreaterThanOrEqual(1);
      expect(c.number).toBeLessThanOrEqual(13);
      expect(c.effectDesc.length).toBeGreaterThan(0);
    }
  });

  it('花色分布与牌堆一致（红黑平衡可用 isRedSuit/isBlackSuit 判断）', () => {
    const red = specs.filter((c) => isRedSuit(c.suit)).length;
    const black = specs.filter((c) => isBlackSuit(c.suit)).length;
    expect(red + black).toBe(114);
    expect(red).toBeGreaterThan(0);
    expect(black).toBeGreaterThan(0);
  });

  it('洗牌：元素集合不变、顺序被打乱（种子随机可复现）', () => {
    // 固定种子 LCG 便于复现
    let seed = 42;
    const rng = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };
    const a = createShuffledDeck(rng).map((c) => c.cardId);
    const b = createShuffledDeck(rng).map((c) => c.cardId);
    expect(new Set(a).size).toBe(114);
    expect([...a].sort()).toEqual([...b].sort());
    expect(a).not.toEqual(b); // 同一牌堆两次洗牌结果不同
  });
});

describe('角色数据（10 名 / 22 技能）', () => {
  it('角色数量与字段', () => {
    const chars = getAllCharacters();
    expect(chars).toHaveLength(10);
    const ids = chars.map((c) => c.characterId);
    expect(new Set(ids).size).toBe(10);
    for (const c of chars) {
      expect(c.hpMax).toBeGreaterThanOrEqual(3);
      expect(c.hpMax).toBeLessThanOrEqual(5);
      expect(['male', 'female']).toContain(c.gender);
      expect(c.skills.length).toBeGreaterThan(0);
    }
  });

  it('技能总数 22，skillId 唯一', () => {
    const chars = getAllCharacters();
    const allSkills = chars.flatMap((c) => c.skills);
    expect(allSkills).toHaveLength(22);
    const ids = allSkills.map((s) => s.skillId);
    expect(new Set(ids).size).toBe(22);
  });

  it('三选一：返回 3 名不重复角色', () => {
    const picks = getRandomCharacters(3, () => 0.5);
    expect(picks).toHaveLength(3);
    expect(new Set(picks.map((c) => c.characterId)).size).toBe(3);
  });
});

describe('身份数据（按人数分配）', () => {
  it('各人数身份池数量与配比', () => {
    const cases: Array<[number, Record<string, number>]> = [
      [4, { lord: 1, loyalist: 1, rebel: 1, spy: 1 }],
      [5, { lord: 1, loyalist: 1, rebel: 2, spy: 1 }],
      [7, { lord: 1, loyalist: 2, rebel: 3, spy: 1 }],
      [8, { lord: 1, loyalist: 2, rebel: 4, spy: 1 }],
      [10, { lord: 1, loyalist: 3, rebel: 4, spy: 2 }],
    ];
    for (const [n, expectCounts] of cases) {
      const pool = getIdentityPool(n);
      expect(pool).toHaveLength(n);
      for (const [type, count] of Object.entries(expectCounts)) {
        expect(pool.filter((i) => i.identityType === type).length, `${n}人 ${type}`).toBe(count);
      }
      expect(pool.filter((i) => i.isLord)).toHaveLength(1);
    }
  });

  it('洗乱后仍含恰好一名主公', () => {
    const pool = createShuffledIdentityPool(8, () => 0.7);
    expect(pool).toHaveLength(8);
    expect(pool.filter((i) => i.isLord)).toHaveLength(1);
  });

  it('不支持的人数抛错', () => {
    expect(() => getIdentityPool(1)).toThrow();
    expect(() => getIdentityPool(11)).toThrow();
  });
});

describe('工具函数', () => {
  it('shuffle 保留元素集合', () => {
    const src = [1, 2, 3, 4, 5];
    const out = shuffle(src, () => 0.3);
    expect([...out].sort()).toEqual([...src].sort());
    expect(src).toEqual([1, 2, 3, 4, 5]); // 不改入参
  });

  it('房间码 6 位且不含易混字符', () => {
    const code = generateRoomCode(() => 0.123);
    expect(code).toHaveLength(6);
    expect(code).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);
  });

  it('clamp 边界', () => {
    expect(clamp(5, 0, 3)).toBe(3);
    expect(clamp(-1, 0, 3)).toBe(0);
    expect(clamp(2, 0, 3)).toBe(2);
  });
});
