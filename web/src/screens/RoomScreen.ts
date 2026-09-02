/**
 * 房间屏：座位列表 / 准备 / 房主配置与开局 / 房码分享。
 */
import { client, type RoomSummary } from '../net/client';
import { clearCredentials } from '../net/client';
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
      .leave-btn { width: 100%; margin-top: 4px; background: transparent; border: 1px solid #3a4d36; color: #9ab89a; border-radius: 10px; padding: 10px; font-size: 14px; cursor: pointer; }
      .leave-btn:hover { color: #ff8a7a; border-color: #ff8a7a; }
      .cfg-row { display: flex; align-items: center; gap: 10px; margin-bottom: 10px; font-size: 14px; color: #c8e0b8; }
      .cfg-row select { background: #182218; color: #e8e8e8; border: 1px solid #3a4d36; border-radius: 8px; padding: 8px; font-size: 14px; }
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
      <button class="leave-btn" id="btnLeave">← 返回大厅</button>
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
  // 超时秒数选项（响应类提示：出闪/无懈/弃牌等）
  const timeoutOptions = [10, 15, 20, 30, 45, 60, 90];
  const curTimeoutSec = Math.round(room.config.responseTimeoutMs / 1000);
  const hostCfgHtml = isHost
    ? `<div class="cfg-row"><span>⏱ 出牌外响应超时</span>
         <select id="cfgTimeout">${timeoutOptions.map((n) => `<option value="${n}" ${n === curTimeoutSec ? 'selected' : ''}>${n} 秒</option>`).join('')}</select>
       </div>`
    : '';
  // 准备按钮：已准备显示"取消准备"（服务端 ready:false 支持取消）
  if (isHost) {
    actions.innerHTML = `
      ${hostCfgHtml}
      <button class="btn-primary" id="btnStart" ${room.seats.length < 4 || !allReady ? 'disabled' : ''}>
        ${room.seats.length < 4 ? `等待玩家加入（${room.seats.length}/4）` : allReady ? '开始游戏' : '有玩家未准备'}
      </button>
      ${me?.ready ? '<button class="btn-secondary" id="btnReady">取消准备</button>' : '<button class="btn-secondary" id="btnReady">准备（房主）</button>'}
    `;
    actions.querySelector('#btnStart')?.addEventListener('click', async () => {
      const btn = actions.querySelector('#btnStart') as HTMLButtonElement;
      btn.disabled = true;
      btn.textContent = '正在开局…';
      const sel = actions.querySelector('#cfgTimeout') as HTMLSelectElement | null;
      const responseTimeoutMs = (sel ? Number(sel.value) : curTimeoutSec) * 1000;
      const r = await client.startGame({ responseTimeoutMs });
      if (r.error) {
        btn.disabled = false;
        btn.textContent = r.error;
      }
    });
    actions.querySelector('#btnReady')?.addEventListener('click', () => {
      client.setReady(!me?.ready);
    });
  } else if (me && !me.ready) {
    actions.innerHTML = `<button class="btn-primary" id="btnReady">准备</button>`;
    actions.querySelector('#btnReady')?.addEventListener('click', () => {
      client.setReady(true);
    });
  } else {
    actions.innerHTML = `
      <div class="wait-tip">已准备，等待房主开局…</div>
      <button class="btn-secondary" id="btnReady">取消准备</button>
    `;
    actions.querySelector('#btnReady')?.addEventListener('click', () => {
      client.setReady(false);
    });
  }

  // 返回大厅（大厅阶段退出房间；房主退出=房间解散）
  root.querySelector('#btnLeave')?.addEventListener('click', async () => {
    const btn = root.querySelector('#btnLeave') as HTMLButtonElement;
    btn.disabled = true;
    const r = await client.leaveRoom();
    clearCredentials(); // 离开即丢弃本地会话（房主解散/普通退出都一样）
    if (r.error) {
      btn.disabled = false;
      btn.textContent = `退出失败：${r.error}`;
      return;
    }
    setState({ screen: 'lobby', room: null, myPlayerId: null });
  });
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c);
}
