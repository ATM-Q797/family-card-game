/**
 * 选角屏：显示自己的身份 + 三选一（含完整技能说明），选中→确认。
 * 服务端 60s 超时自动选第一项（决策 #12）。
 */
import type { PromptPayload } from '../net/view';
import type { CharacterSelectMeta } from '../net/view';
import { client } from '../net/client';

const IDENTITY_NAME: Record<string, string> = { lord: '主公', loyalist: '忠臣', rebel: '反贼', spy: '内奸' };
const IDENTITY_BADGE: Record<string, string> = { lord: 'badge-lord', loyalist: 'badge-loyalist', rebel: 'badge-rebel', spy: 'badge-spy' };

export function renderCharacterSelect(root: HTMLElement, prompt: PromptPayload, onConfirmed?: () => void): void {
  const meta = (prompt.meta ?? {}) as Partial<CharacterSelectMeta>;
  const isLord = meta.isLord ?? false;
  const candidates = meta.candidates ?? [];

  root.innerHTML = `
    <style>
      .charsel { max-width: 860px; margin: 4vh auto; padding: 20px; text-align: center; }
      .identity-box { display: inline-flex; align-items: center; gap: 10px; background: #22301f; border: 1px solid #3a4d36;
                      border-radius: 12px; padding: 10px 22px; margin-bottom: 20px; }
      .identity-box .label { color: #9ab89a; font-size: 13px; }
      .badge { font-size: 15px; font-weight: 700; padding: 4px 14px; border-radius: 12px; }
      .badge-lord { background: #7a5c00; color: #ffd97a; }
      .badge-loyalist { background: #2a4d2a; color: #a8d08d; }
      .badge-rebel { background: #5a2a2a; color: #ff8a7a; }
      .badge-spy { background: #4a3a5a; color: #c8b8ff; }
      .identity-desc { color: #9ab89a; font-size: 12px; margin-top: 4px; max-width: 420px; }
      .identity-text { text-align: center; }
      .charsel h1 { font-size: 22px; margin-bottom: 20px; }
      .charsel h1 .lord-mark { color: #ffd97a; }
      .char-grid { display: flex; gap: 16px; justify-content: center; flex-wrap: wrap; margin-bottom: 20px; }
      .char-card { width: 230px; background: #22301f; border: 2px solid #3a4d36; border-radius: 14px; padding: 18px 14px;
                   cursor: pointer; transition: transform .12s, border-color .12s; text-align: left; }
      .char-card:hover { border-color: #7ec850; }
      .char-card.selected { border-color: #ffd97a; transform: translateY(-6px); box-shadow: 0 6px 18px rgba(255,217,122,0.25); }
      .char-card .name { font-size: 20px; font-weight: 700; margin-bottom: 2px; }
      .char-card .hp { color: #ff8a7a; font-size: 13px; margin-bottom: 10px; }
      .char-card .skill { margin-bottom: 8px; }
      .char-card .skill .sn { color: #a8d08d; font-size: 13px; font-weight: 600; }
      .char-card .skill .sd { color: #9ab89a; font-size: 12px; line-height: 1.55; margin-top: 2px; }
      .confirm-btn { background: #4a7c3a; color: #fff; border: none; border-radius: 10px; padding: 13px 46px;
                     font-size: 16px; cursor: pointer; }
      .confirm-btn:disabled { opacity: 0.4; cursor: default; }
      .confirm-btn:hover:not(:disabled) { background: #5a9446; }
      .countdown { color: #ffd97a; font-size: 14px; margin-top: 16px; }
      .lock-tip { color: #9ab89a; font-size: 13px; margin-top: 10px; min-height: 18px; }
    </style>
    <div class="charsel">
      <div class="identity-box">
        <span class="label">你的身份</span>
        <span class="badge ${IDENTITY_BADGE[meta.identity ?? ''] ?? ''}">${IDENTITY_NAME[meta.identity ?? ''] ?? '未知'}</span>
        <span class="identity-text"><div class="identity-desc">${escapeHtml(meta.identityDescription ?? '')}</div></span>
      </div>
      <h1>${isLord ? '<span class="lord-mark">👑 主公公开选角</span>' : '请选择你的角色<span style="font-size:13px;color:#9ab89a">（仅自己可见）</span>'}</h1>
      <div class="char-grid">
        ${candidates
          .map(
            (c) => `
          <div class="char-card" data-cid="${escapeHtml(c.characterId)}">
            <div class="name">${escapeHtml(c.name)}</div>
            <div class="hp">❤ ${c.hpMax} 血${isLord ? ' +1（主公）' : ''}</div>
            ${c.skills
              .map(
                (s) => `
              <div class="skill">
                <div class="sn">【${escapeHtml(s.name)}】</div>
                <div class="sd">${escapeHtml(s.description)}</div>
              </div>`,
              )
              .join('')}
          </div>`,
          )
          .join('')}
      </div>
      <button class="confirm-btn" id="btnConfirm" disabled>确 认</button>
      <div class="lock-tip" id="lockTip">请先选择一名角色</div>
      <div class="countdown" id="cd"></div>
    </div>
  `;

  let selectedCid: string | null = null;
  const btn = root.querySelector('#btnConfirm') as HTMLButtonElement;
  const lockTip = root.querySelector('#lockTip') as HTMLElement;

  root.querySelectorAll('.char-card').forEach((el) => {
    el.addEventListener('click', () => {
      root.querySelectorAll('.char-card').forEach((c) => c.classList.remove('selected'));
      el.classList.add('selected');
      selectedCid = (el as HTMLElement).dataset.cid ?? null;
      btn.disabled = !selectedCid;
      lockTip.textContent = selectedCid ? '已选中，点击确认（确认前可更换）' : '请先选择一名角色';
    });
  });

  btn.addEventListener('click', () => {
    if (!selectedCid) return;
    const cid = selectedCid;
    // 已提交：锁界面等待服务端确认
    btn.disabled = true;
    btn.textContent = '已选择 ✓';
    lockTip.textContent = '等待其他玩家选择…';
    root.querySelectorAll('.char-card').forEach((c) => ((c as HTMLElement).style.pointerEvents = 'none'));
    client.submitAction(prompt.promptId, { type: 'choose_character', characterId: cid }, (err) => {
      if (err) {
        lockTip.textContent = err;
        btn.disabled = false;
        btn.textContent = '确 认';
        root.querySelectorAll('.char-card').forEach((c) => ((c as HTMLElement).style.pointerEvents = ''));
        return;
      }
      // 确认成功立即切到对局屏（不要依赖 choose_character 提示是否还在，提交会清空 prompt）
      onConfirmed?.();
    });
  });

  // 倒计时（60s，超时服务端自动选第一项）
  const cd = root.querySelector('#cd') as HTMLElement;
  const deadline = prompt.deadlineAt ?? Date.now() + (prompt.deadlineMs ?? 60_000);
  const tick = () => {
    const remain = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
    cd.textContent = `⏳ ${remain}s 内选择（超时自动选第一项）`;
    if (remain > 0) setTimeout(tick, 250);
  };
  tick();
}

function escapeHtml(s: string): string {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c);
}
