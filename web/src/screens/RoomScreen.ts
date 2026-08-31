/**
 * 房间屏：座位列表 / 准备 / 房主配置与开局 / 房码分享。
 */
import { client, type RoomSummary } from '../net/client';
import { setState, getState } from '../state';

export function renderRoom(root: HTMLElement, room: RoomSummary): void {
  const { myPlayerId } = getState();
  const isHost = room.hostPlayerId === myPlayerId;
  const allReady = room.seats.every((s) => s.ready);
  const me = room.seats.find((s) => s.playerId === myPlayerId);

  root.innerHTML = `
    <style>
      .room { max-width: 520px; margin: 6vh auto; padding: 24px; }
      .code-box { text-align: center; background: #22301f; border: 1px dashed #7ec850; border-radius: 12px; padding: 18px; margin-bottom: 18px; cursor: pointer; }
      .code-box .code { font-size: 34px; letter-spacing: 10px; font-weight: 700; color: #a8d08d; font-family: ui-monospace, monospace; }
      .code-box .hint { font-size: 12px; color: #9ab89a; margin-top: 6px; }
      .seats { background: #22301f; border: 1px solid #3a4d36; border-radius: 12px; padding: 8px 16px; margin-bottom: 18px; }
      .seat { display: flex; align-items: center; gap: 10px; padding: 10px 0; border-bottom: 1px solid #2a3a28; font-size: 15px; }
      .seat:last-child { border-bottom: none; }
      .seat .no { width: 28px; color: #6a8a68; font-size: 13px; }
      .seat .name { flex: 1; }
      .tag { font-size: 11px; padding: 2px 8px; border-radius: 10px; background: #3a4d36; color: #9ab89a; }
      .tag.host { color: #ffd97a; }
      .tag.ready { color: #7ec850; }
      .tag.offline { color: #ff8a7a; }
      .empty-seat { color: #55684f; }
      .actions button { width: 100%; padding: 13px; font-size: 16px; border: none; border-radius: 10px; cursor: pointer; margin-bottom: 10px; }
      .btn-primary { background: #4a7c3a; color: #fff; }
      .btn-primary:hover { background: #5a9446; }
      .btn-secondary { background: transparent; border: 1px solid #3a4d36 !important; color: #9ab89a; }
      .wait-tip { text-align: center; color: #9ab89a; font-size: 14px; padding: 12px; }
      .copied { color: #7ec850 !important; }
    </style>
    <div class="room">
      <div class="code-box" id="codeBox" title="点击复制房间码">
        <div class="code">${room.roomCode}</div>
        <div class="hint" id="codeHint">点击复制房间码，分享给家人</div>
      </div>
      <div class="seats">
        ${room.seats
          .map(
            (s, i) => `
          <div class="seat">
            <span class="no">${i + 1}</span>
            <span class="name">${escapeHtml(s.nickname)}${s.playerId === myPlayerId ? '（我）' : ''}</span>
            ${s.isHost ? '<span class="tag host">房主</span>' : ''}
            ${s.ready ? '<span class="tag ready">已准备</span>' : '<span class="tag">未准备</span>'}
            ${s.connected ? '' : '<span class="tag offline">离线</span>'}
          </div>`,
          )
          .join('')}
        ${Array.from({ length: Math.max(0, 4 - room.seats.length) })
          .map(
            (_, i) =>
              `<div class="seat empty-seat"><span class="no">${room.seats.length + i + 1}</span><span class="name">等待加入…</span></div>`,
          )
          .join('')}
      </div>
      <div class="actions" id="actions"></div>
    </div>
  `;

  // 复制房间码
  root.querySelector('#codeBox')?.addEventListener('click', () => {
    navigator.clipboard
      ?.writeText(room.roomCode)
      .then(() => {
        const hint = root.querySelector('#codeHint');
        if (hint) {
          hint.textContent = '✓ 已复制';
          hint.classList.add('copied');
          setTimeout(() => {
            hint.textContent = '点击复制房间码，分享给家人';
            hint.classList.remove('copied');
          }, 1500);
        }
      })
      .catch(() => {});
  });

  const actions = root.querySelector('#actions') as HTMLElement;
  if (isHost && me && !me.ready) {
    // 房主也需要准备（修复：此前房主无准备按钮导致全员准备永远无法满足）
    actions.innerHTML = `<button class="btn-primary" id="btnReady">准备（房主）</button>`;
    actions.querySelector('#btnReady')?.addEventListener('click', () => {
      client.setReady(true);
    });
  } else if (isHost) {
    actions.innerHTML = `
      <button class="btn-primary" id="btnStart" ${room.seats.length < 4 || !allReady ? 'disabled' : ''}>
        ${room.seats.length < 4 ? `等待玩家加入（${room.seats.length}/4）` : allReady ? '开始游戏' : '有玩家未准备'}
      </button>
      <div class="wait-tip">超时秒数：${Math.round(room.config.responseTimeoutMs / 1000)}s（可在开局时调整）</div>
    `;
    actions.querySelector('#btnStart')?.addEventListener('click', async () => {
      const btn = actions.querySelector('#btnStart') as HTMLButtonElement;
      btn.disabled = true;
      btn.textContent = '正在开局…';
      // 默认响应 20s；家庭休闲向可在此加配置入口
      const r = await client.startGame({ responseTimeoutMs: room.config.responseTimeoutMs ?? 20_000 });
      if (r.error) {
        btn.disabled = false;
        btn.textContent = r.error;
      }
    });
  } else if (me && !me.ready) {
    actions.innerHTML = `<button class="btn-primary" id="btnReady">准备</button>`;
    actions.querySelector('#btnReady')?.addEventListener('click', () => {
      client.setReady(true);
    });
  } else {
    actions.innerHTML = `<div class="wait-tip">已准备，等待房主开局…</div>`;
  }
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c);
}
