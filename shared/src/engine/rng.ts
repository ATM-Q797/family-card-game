/**
 * 随机数服务：可注入、可种子化（测试可复现牌局）。
 * 服务端注入真随机；测试注入种子随机。
 */

/** 随机数源：next() 返回 [0, 1) */
export interface Rng {
  next(): number;
}

/** mulberry32 种子随机（确定性强，适合测试复现） */
export function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  return {
    next(): number {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
  };
}

/** [0, max) 整数 */
export function rngInt(rng: Rng, max: number): number {
  return Math.floor(rng.next() * max);
}

/** [min, max] 闭区间整数 */
export function rngIntRange(rng: Rng, min: number, max: number): number {
  return min + rngInt(rng, max - min + 1);
}

/** Fisher-Yates 洗牌（返回新数组） */
export function rngShuffle<T>(rng: Rng, arr: readonly T[]): T[] {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = rngInt(rng, i + 1);
    const tmp = out[i] as T;
    out[i] = out[j] as T;
    out[j] = tmp;
  }
  return out;
}

/** 随机取 1 个 */
export function rngPick<T>(rng: Rng, arr: readonly T[]): T | undefined {
  if (arr.length === 0) return undefined;
  return arr[rngInt(rng, arr.length)];
}
