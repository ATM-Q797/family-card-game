/**
 * 家人牌 · 身份数据层
 * 身份池按人数分配（《开发规范及详细规则文档.md》2.5.1）。
 */
import type { CampType, IdentityType } from './Enums';
import type { IIdentity } from './Interfaces';
import { shuffle } from '../utils';

interface IdentityConfig {
  identityType: IdentityType;
  name: string;
  camp: CampType;
  isLord: boolean;
  description: string;
}

/** 四种身份的基础配置 */
export const IDENTITY_CONFIGS: readonly IdentityConfig[] = [
  {
    identityType: 'lord',
    name: '主公',
    camp: 'loyalist',
    isLord: true,
    description: '阵营核心，存活是忠臣胜利的前提；死亡则反贼直接胜利；开局亮明身份；击杀忠臣有惩罚。',
  },
  {
    identityType: 'loyalist',
    name: '忠臣',
    camp: 'loyalist',
    isLord: false,
    description: '保护主公，协助主公消灭反贼与内奸；与主公共享胜利。',
  },
  {
    identityType: 'rebel',
    name: '反贼',
    camp: 'rebel',
    isLord: false,
    description: '击杀主公即可获得胜利；反贼间为同一阵营。',
  },
  {
    identityType: 'spy',
    name: '内奸',
    camp: 'neutral',
    isLord: false,
    description: '成为最后存活角色（先消灭忠臣、反贼，再与主公单挑取胜）。',
  },
];

/** 各人数下的身份数量配置（规则文档 2.5.1；6人/8人取第一种配比） */
export const IDENTITY_COUNTS: Record<number, { lord: number; loyalist: number; rebel: number; spy: number }> = {
  2: { lord: 1, loyalist: 0, rebel: 1, spy: 0 },
  3: { lord: 1, loyalist: 1, rebel: 1, spy: 0 },
  4: { lord: 1, loyalist: 1, rebel: 1, spy: 1 },
  5: { lord: 1, loyalist: 1, rebel: 2, spy: 1 },
  6: { lord: 1, loyalist: 1, rebel: 3, spy: 1 },
  7: { lord: 1, loyalist: 2, rebel: 3, spy: 1 },
  8: { lord: 1, loyalist: 2, rebel: 4, spy: 1 },
  9: { lord: 1, loyalist: 3, rebel: 4, spy: 1 },
  10: { lord: 1, loyalist: 3, rebel: 4, spy: 2 },
};

/** 按人数生成身份池（未洗牌），超范围抛错 */
export function getIdentityPool(playerCount: number): IIdentity[] {
  const counts = IDENTITY_COUNTS[playerCount];
  if (!counts) {
    throw new Error(`不支持的玩家人数: ${playerCount}（支持 2-10）`);
  }
  const pool: IIdentity[] = [];
  for (const config of IDENTITY_CONFIGS) {
    const n = counts[config.identityType];
    for (let i = 0; i < n; i++) {
      pool.push({ ...config });
    }
  }
  return pool;
}

/** 生成洗乱的身份池 */
export function createShuffledIdentityPool(playerCount: number, random: () => number = Math.random): IIdentity[] {
  return shuffle(getIdentityPool(playerCount), random);
}
