/**
 * 选角屏：私密三选一（主公公开三选一），60s 倒计时。
 */
import type { PromptPayload } from '../net/view';
import { client } from '../net/client';

export function renderCharacterSelect(root: HTMLElement, prompt: PromptPayload, isLord: boolean): void {
  root.innerHTML = `
    <style>
      .charsel { max-width: 720px; margin: 8vh auto; padding: 24px; text-align: center; }
      .charsel h1 { font-size: 24px; margin-bottom: 6px; }
      .charsel .sub { color: ${isLord ? '#ffd97a' : '#9ab89a'}; font-size: 14px; margin-bottom: 30px; }
      .char-grid { display: flex; gap: 18px; justify-content: center; flex-wrap: wrap; }
      .char-card { width: 180px; background: #22301f; border: 2px solid #3a4d36; border-radius: 14px; padding: 22px 14px; cursor: pointer; transition: transform .12s, border-color .12s; }
      .char-card:hover { transform: translateY(-6px); border-color: #7ec850; }
      .char-card .avatar { font-size: 52px; margin-bottom: 10px; }
      .char-card .name { font-size: 19px; font-weight: 700; margin-bottom: 4px; }
      .char-card .hp { color: #ff8a7a; font-size: 13px; margin-bottom: 12px; }
      .char-card .skills { font-size: 12px; color: #9ab89a; text-align: left; line-height: 1.6; }
      .countdown { color: #ffd97a; font-size: 15px; margin-top: 24px; }
    </style>
    <div class="charsel">
      <h1>选择你的角色</h1>
      <div class="sub">${isLord ? '👑 你是主公，选择将公开给所有人' : '仅自己可见，请放心选择'}</div>
      <div class="char-grid">
        ${prompt.options
          ?.map(
            (o) => `
          <div class="char-card" data-cid="${o.id}">
            <div class="avatar">🎭</div>
            <div class="name">${escapeHtml(o.text)}</div>
            <div class="hp">点击选择</div>
          </div>`,
          )
          .join('')}
      </div>
      <div class="countdown" id="cd"></div>
    </div>
  `;
  root.querySelectorAll('.char-card').forEach((el) => {
    el.addEventListener('click', () => {
      const cid = (el as HTMLElement).dataset.cid;
      if (cid) client.submitAction(prompt.promptId, { type: 'choose_character', characterId: cid });
      root.querySelectorAll('.char-card').forEach((c) => ((c as HTMLElement).style.opacity = '0.4'));
      (el as HTMLElement).style.opacity = '1';
    });
  });
  // 倒计时
  const cd = root.querySelector('#cd') as HTMLElement;
  const deadline = prompt.deadlineAt ?? Date.now() + prompt.deadlineMs;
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
