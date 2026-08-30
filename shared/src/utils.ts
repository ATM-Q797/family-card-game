/**
 * 家人牌 · 通用工具函数
 * 纯函数，浏览器与服务器通用。随机函数一律可注入（服务端真随机、测试种子随机）。
 */

/** [min, max] 闭区间随机整数 */
export function randomInt(min: number, max: number, random: () => number = Math.random): number {
  return Math.floor(random() * (max - min + 1)) + min;
}

/** Fisher-Yates 洗牌（返回新数组，不修改入参） */
export function shuffle<T>(arr: readonly T[], random: () => number = Math.random): T[] {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = randomInt(0, i, random);
    const tmp = out[i] as T;
    out[i] = out[j] as T;
    out[j] = tmp;
  }
  return out;
}

/** 随机取 1 个（空数组返回 undefined） */
export function randomPick<T>(arr: readonly T[], random: () => number = Math.random): T | undefined {
  if (arr.length === 0) return undefined;
  return arr[randomInt(0, arr.length - 1, random)];
}

/** 随机取 N 个（不重复；不足 N 个时返回全部） */
export function randomPickMultiple<T>(arr: readonly T[], count: number, random: () => number = Math.random): T[] {
  return shuffle(arr, random).slice(0, Math.max(0, Math.min(count, arr.length)));
}

/** 数值钳制 */
export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/** 生成唯一 ID（无加密需求，时间戳+随机数） */
export function generateId(prefix = ''): string {
  return `${prefix}${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

/** 生成 6 位房间码（剔除易混淆字符 0O1lI） */
export function generateRoomCode(random: () => number = Math.random): string {
  const chars = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars[randomInt(0, chars.length - 1, random)] ?? 'X';
  }
  return code;
}
