/**
 * 显示层纯函数（便于回归测试）：中央区处理牌过滤、日志合并、系统事件文案、结算标题。
 */
import type { GameEndSummary } from './view';

export interface CardLike {
  cardId: string;
}

/**
 * 中央区可展示/可点选的处理区亮牌。
 * 只有"当前提示的可选牌"才可见：提示一换（如五谷 → 弃牌），上一轮亮牌必须立即消失，避免点了无效。
 */
export function pickableProcessingCards<T extends CardLike>(processing: T[], cardChoices: string[] | undefined): T[] {
  const ids = new Set(cardChoices ?? []);
  return processing.filter((c) => ids.has(c.cardId));
}

/** 合并引擎日志与系统事件日志：系统日志若已在视图日志中则不重复显示 */
export function mergeLogLines(viewLogs: string[], systemLogs: string[]): string[] {
  const seen = new Set(viewLogs);
  return [...viewLogs, ...systemLogs.filter((line) => line && !seen.has(line))];
}

export interface SystemEvent {
  type: string;
  data: unknown;
}

/** 系统 gameEvent（看门狗/托管等）→ 日志行；普通引擎日志返回 null（视图里已有，避免重复） */
export function formatSystemEvent(evt: SystemEvent, players: { playerId: string; playerName: string }[]): string | null {
  if (evt.type === 'ai_mode') {
    const d = evt.data as { playerId?: string; isAI?: boolean } | null;
    if (!d?.playerId) return null;
    const name = players.find((p) => p.playerId === d.playerId)?.playerName ?? d.playerId;
    return d.isAI ? `${name} 进入托管` : `${name} 恢复操作`;
  }
  if (evt.type === 'log') {
    // 引擎日志已随视图下发；这里只消费纯系统广播（看门狗等），避免重复与日志回卷
    const line = (evt.data as { line?: unknown } | null)?.line;
    if (typeof line !== 'string' || !line) return null;
    return line.startsWith('看门狗') ? line : null;
  }
  return null;
}

const CAMP_NAME: Record<string, string> = { loyalist: '主公方胜 🎉', rebel: '反贼胜 🎉', neutral: '内奸胜 🎉' };

/**
 * 结算屏标题/描述：有胜方用阵营名；无胜方（maxTurns 中止 / 看门狗判平）给明确标题，
 * 且描述不再与标题重复同一句。
 */
export function endScreenText(summary: Pick<GameEndSummary, 'winnerCamp' | 'winnerDescription'>): { title: string; desc: string } {
  const desc = (summary.winnerDescription ?? '').trim();
  if (summary.winnerCamp) {
    return { title: CAMP_NAME[summary.winnerCamp] ?? summary.winnerCamp, desc };
  }
  const title = desc.includes('判平') ? '平局' : '对局中止';
  return { title, desc: desc === title ? '' : desc };
}
