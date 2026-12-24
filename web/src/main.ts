/**
 * 家人牌客户端入口：屏幕路由 + 服务端事件绑定。
 *
 * 屏幕流（设计文档 §6.1）：大厅 → 房间 → 选角 → 对局 → 结算（再来一局）。
 */
import './style.css';
import { client, clearCredentials, loadCredentials, type PromptPayload } from './net/client';
import type { GameView } from './net/view';
import { getState, setState, subscribe } from './state';
import { renderLobby } from './screens/LobbyScreen';
import { renderRoom } from './screens/RoomScreen';
import { renderGame, renderGameBoard, renderGamePromptOnly } from './screens/GameScreen';
import { renderCharacterSelect } from './screens/CharacterSelectScreen';
import { renderEnd } from './screens/EndScreen';
import { formatSystemEvent } from './net/display';
import {
  screenAfterCharacterConfirm,
  screenForRoomPhase,
  shouldEnterGameForPrompt,
  shouldLeaveCharacterSelect,
} from './net/uiRoute';

const app = document.querySelector<HTMLDivElement>('#app')!;

/** 全局样式 */
document.head.insertAdjacentHTML(
  'beforeend',
  `<style>
    * { margin: 0; padding: 0; }
    body { font-family: system-ui, -apple-system, 'PingFang SC', sans-serif; background: #141c12; color: #e8e8e8; min-height: 100vh; }
    ::-webkit-scrollbar { width: 6px; }
    ::-webkit-scrollbar-thumb { background: #3a4d36; border-radius: 3px; }
    .conn-banner { position: fixed; top: 0; left: 0; right: 0; background: #7a5c00; color: #ffd97a; text-align: center; font-size: 12px; padding: 4px; z-index: 999; }
  </style>`,
);

// ─────────────────────────── 服务端事件 → 状态 ───────────────────────────

client.on('roomUpdate', (room) => {
  const st = getState();
  setState({ room });
  if (st.screen === 'room') renderRoom(app, room);
});

client.on('roomDissolved', () => {
  // 房主退出解散房间，或对局结束后房间关闭 → 全员回大厅
  clearCredentials();
  setState({ screen: 'lobby', room: null, myPlayerId: null, view: null, prompt: null, gameEnd: null });
});

client.on('gameStart', () => {
  setState({ screen: 'game', view: null, prompt: null, gameEnd: null, systemLogs: [] });
});

/** 系统事件（看门狗强制推进/托管等）→ 日志区；引擎日志已随视图下发，合并时按行去重 */
client.on('gameEvent', (evt) => {
  const st = getState();
  const line = formatSystemEvent(evt, st.view?.players ?? []);
  if (!line) return;
  setState({ systemLogs: [...st.systemLogs, line].slice(-50) });
  if (getState().screen === 'game') renderGameBoard(app);
});

client.on('view', (view: GameView) => {
  setState({ view });
  const st = getState();
  // 选角确认（或超时自动选角）后角色已分配 → 离开选角屏。
  // 注意：不能用 prompt?.kind === 'choose_character' 判断——提交成功会清空 prompt，会卡在等待页。
  const me = view.players.find((p) => p.playerId === st.myPlayerId);
  if (shouldLeaveCharacterSelect(st.screen, me?.characterName)) {
    setState({ screen: 'game', prompt: null, promptDeadlineAt: null });
    renderGame(app);
    return;
  }
  if (st.screen === 'game') renderGameBoard(app); // 只更新棋盘（不重建提示条，避免吞点击）
});

/** 选角确认成功：立即切到对局屏，不再停在"等待其他玩家选择…" */
function confirmCharacterSelection(): void {
  const st = getState();
  const next = screenAfterCharacterConfirm(st.screen);
  if (next === st.screen) return;
  setState({ screen: next, prompt: null, promptDeadlineAt: null });
  if (st.view) renderGame(app);
}

client.on('prompt', (prompt: PromptPayload) => {
  // 选角提示 → 独立屏；其余提示进对局屏提示条
  if (prompt.kind === 'choose_character') {
    setState({ screen: 'characterSelect', prompt, promptDeadlineAt: prompt.deadlineAt });
    renderCharacterSelect(app, prompt, confirmCharacterSelection);
    return;
  }
  setState({ prompt, promptDeadlineAt: prompt.deadlineAt });
  const st = getState();
  if (st.screen !== 'game') {
    // 刷新/重连竞态：服务端补发的提示可能先于界面恢复到达——切回对局屏，不能直接丢弃
    if (shouldEnterGameForPrompt(prompt.kind, st.screen, st.myPlayerId !== null && st.room !== null)) {
      setState({ screen: 'game' });
      if (st.view) renderGame(app);
    }
    return;
  }
  // 若对局屏还没渲染（首个 prompt 先于 view 到达），先整屏渲染
  if (!app.querySelector('.game')) {
    renderGame(app);
    return;
  }
  // 新提示到达：整屏重绘，同帧清掉中央区上一轮亮牌/旧提示（避免残影点了无效）
  renderGame(app);
});

client.on('promptCancelled', ({ promptId }) => {
  if (getState().prompt?.promptId !== promptId) return;
  setState({ prompt: null, promptDeadlineAt: null });
  // 只改状态不重绘会留着旧提示条与旧按钮：取消/超时后必须同帧清掉 DOM
  if (getState().screen === 'game') renderGamePromptOnly(app);
});

client.on('gameEnd', (summary) => {
  setState({ screen: 'end', gameEnd: summary, prompt: null, promptDeadlineAt: null });
});

client.on('rematchPrompt', ({ fromPlayerId }) => {
  if (getState().screen !== 'end') return;
  const me = getState().myPlayerId;
  if (me && me !== fromPlayerId) {
    const tip = app.querySelector('#waitTip');
    if (tip) tip.textContent = '房主请求再来一局，请点击「再来一局」确认';
  }
});

client.on('error', ({ message }) => {
  console.error('[服务端错误]', message);
});

// 断线提示：socket.io 自动重连中显示横幅，恢复后消失
client.on('hello', () => {
  document.querySelector('.conn-banner')?.remove();
});
client.on('connState', ({ online, reason }) => {
  const existing = document.querySelector('.conn-banner');
  if (online) {
    existing?.remove();
    return;
  }
  if (existing) return;
  const el = document.createElement('div');
  el.className = 'conn-banner';
  el.textContent = `⚠ 连接断开（${reason === 'transport close' ? '网络中断' : reason || '未知'}），正在自动重连…`;
  document.body.appendChild(el);
});

// ── 启动自动恢复：本窗口有会话凭据（含意外关闭后从 localStorage 兜底）→ 自动重连回房 ──
(async () => {
  const creds = loadCredentials();
  if (!creds) return;
  try {
    await client.connect();
    const { room, view, gameEnd } = await client.reconnect();
    setState({
      screen: screenForRoomPhase(room.phase),
      myPlayerId: creds.playerId,
      myNickname: creds.nickname,
      room,
      view,
      gameEnd,
    });
    // 关键：状态恢复后必须重绘一次，否则界面会停在大厅（对局屏/选角屏不会自己刷新）
    render();
  } catch {
    // 凭据失效（房间已解散/对局已结束）→ 留在大厅，清除失效凭据
    clearCredentials();
  }
})();

// ─────────────────────────── 渲染循环 ───────────────────────────

function render(): void {
  const st = getState();
  switch (st.screen) {
    case 'room':
      if (st.room) renderRoom(app, st.room);
      break;
    case 'characterSelect':
      // 由 prompt 事件直接渲染
      break;
    case 'game':
      if (st.view) renderGame(app);
      break;
    case 'end':
      if (st.gameEnd) renderEnd(app, st.gameEnd, st.room);
      break;
    case 'lobby':
    default:
      renderLobby(app);
  }
}

subscribe((st) => {
  // 屏幕切换时整体重绘；对局中由事件直接重绘避免闪烁
  if (st.screen === 'lobby' || st.screen === 'end') render();
});

render();
