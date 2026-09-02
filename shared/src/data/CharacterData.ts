/**
 * 家人牌 · 角色数据层
 * 静态配置来自 characters.generated.ts（由 tools/export.mjs 从 群家人卡牌.xlsx 生成，勿手改）。
 */
import { GENERATED_CHARACTERS, type GeneratedCharacterSpec } from './characters.generated';
import type { ICharacter } from './Interfaces';
import { shuffle } from '../utils';

/** 由生成配置创建一名角色实例（技能附带回合内使用计数） */
export function createCharacter(spec: GeneratedCharacterSpec): ICharacter {
  return {
    characterId: spec.characterId,
    name: spec.name,
    hpMax: spec.hpMax,
    note: spec.note,
    gender: spec.gender,
    skills: spec.skills.map((s) => ({
      skillId: s.skillId,
      name: s.name,
      description: s.description,
      triggerType: s.triggerType,
      timesUsedThisTurn: 0,
    })),
  };
}

/** 全部角色 */
export function getAllCharacters(): ICharacter[] {
  return GENERATED_CHARACTERS.map(createCharacter);
}

/** 按 characterId 查找角色 */
export function getCharacterById(characterId: string): ICharacter | undefined {
  const spec = GENERATED_CHARACTERS.find((c) => c.characterId === characterId);
  return spec ? createCharacter(spec) : undefined;
}

/** 随机抽取 N 名角色（不重复；供"三选一"使用；exclude：已被选走的角色，候选中不再出现） */
export function getRandomCharacters(
  count: number,
  random: () => number = Math.random,
  exclude: ReadonlySet<string> = new Set(),
): ICharacter[] {
  const pool = GENERATED_CHARACTERS.filter((c) => !exclude.has(c.characterId));
  const shuffled = shuffle(pool, random);
  return shuffled.slice(0, Math.max(0, Math.min(count, shuffled.length))).map(createCharacter);
}
