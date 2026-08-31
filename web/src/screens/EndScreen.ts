/**
 * 结算屏：身份揭晓 / 胜负 / 再来一局。
 */
import type { GameEndSummary, RoomSummary } from '../net/view';
import { client } from '../net/client';
import { setState } from '../state';

const IDENTITY_NAME: Record<string, string> = { lord: '主公', loyalist: '忠臣', rebel: '反贼', spy: '内奸' };
const CAMP_NAME: Record<string, string> = { loyalist: '主公方胜 🎉', rebel: '反贼胜 🎉', neutral: '内奸胜 🎉' };

export function renderEnd(root: HTMLElement, summary: GameEndSummary, room: RoomSummary | null): void {
  const campText = summary.winnerCamp ? (CAMP_NAME[summary.winnerCamp] ?? summary.winnerCamp) : summary.winnerDescription;
  root.innerHTML = `
    <style>
      .end { max-width: 560px; margin: 8vh auto; padding: 24px; text-align: center; }
      .end h1 { font-size: 30px; margin-bottom: 6px; }
      .end .desc { color: #a8d08d; margin-bottom: 28px; }
      .identity-list { background: #22301f; border: 1px solid #3a4d36; border-radius: 12px; padding: 8px 18px; margin-bottom: 26px; }
      .identity-row { display: flex; align-items: center; gap: 10px; padding: 12px 0; border-bottom: 1px solid #2a3a28; font-size: 15px; }
      .identity-row:last-child { border-bottom: none; }
      .identity-row .name { flex: 1; text-align: left; }
      .identity-row .dead { color: #777; text-decoration: line-through; }
      .badge { font-size: 12px; padding: 3px 10px; border-radius: 10px; }
      .badge.lord { background: #7a5c00; color: #ffd97a; }
      .badge.loyalist { background: #2a4d2a; color: #a8d08d; }
      .badge.rebel { background: #5a2a2a; color: #ff8a7a; }
      .badge.spy { background: #4a3a5a; color: #c8b8ff; }
      .end button { background: #4a7c3a; color: #fff; border: none; border-radius: 10px; padding: 13px 32px; font-size: 16px; cursor: pointer; }
      .end .wait { color: #9ab89a; font-size: 13px; margin-top: 12px; min-height: 18px; }
    </style>
    <div class="end">
      <h1>${campText}</h1>
      <div class="desc">${escapeHtml(summary.winnerDescription)}</div>
      <div class="identity-list">
        ${summary.identities
          .map(
            (p) => `
          <div class="identity-row">
            <span class="name ${p.alive ? '' : 'dead'}">${escapeHtml(p.playerName)}（${escapeHtml(p.character ?? '?')}）${p.alive ? '' : ' ☠'}</span>
            <span class="badge ${p.identity ?? ''}">${IDENTITY_NAME[p.identity ?? ''] ?? '未知'}</span>
          </div>`,
          )
          .join('')}
      </div>
      <button id="btnRematch">🔄 再来一局</button>
      <div class="wait" id="waitTip"></div>
    </div>
  `;
  root.querySelector('#btnRematch')?.addEventListener('click', async () => {
    const tip = root.querySelector('#waitTip') as HTMLElement;
    try {
      const r = await client.rematch();
      if (r.error) {
        tip.textContent = r.error;
      } else if (r.started) {
        // 全员已确认直接开新局（gameStart 事件会切屏）
        tip.textContent = '新局开始！';
      } else {
        tip.textContent = '已发起，等待其他玩家确认…';
      }
    } catch (e) {
      tip.textContent = String((e as Error).message);
    }
  });
}

function escapeHtml(s: string): string {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c);
}
