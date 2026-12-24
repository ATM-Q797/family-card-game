/**
 * 大厅屏：输入昵称 → 建房 / 加入房间码 / 断线重连。
 */
import { client, loadCredentials, loadLastRoom } from '../net/client';
import { setState } from '../state';

export function renderLobby(root: HTMLElement): void {
  const creds = loadCredentials();
  root.innerHTML = `
    <style>
      .lobby { max-width: 420px; margin: 10vh auto; padding: 24px; }
      .lobby h1 { text-align: center; font-size: 28px; margin-bottom: 4px; }
      .lobby .sub { text-align: center; color: #9ab89a; margin-bottom: 28px; font-size: 13px; }
      .card { background: #22301f; border: 1px solid #3a4d36; border-radius: 12px; padding: 20px; margin-bottom: 16px; }
      .card h2 { font-size: 15px; margin: 0 0 12px; color: #a8d08d; }
      label { display: block; font-size: 12px; color: #9ab89a; margin-bottom: 4px; }
      input { width: 100%; box-sizing: border-box; background: #182218; color: #e8e8e8; border: 1px solid #3a4d36;
              border-radius: 8px; padding: 10px 12px; font-size: 16px; margin-bottom: 12px; }
      input:focus { outline: none; border-color: #7ec850; }
      button { width: 100%; background: #4a7c3a; color: #fff; border: none; border-radius: 8px;
               padding: 12px; font-size: 15px; cursor: pointer; }
      button:hover { background: #5a9446; }
      button:disabled { opacity: 0.5; cursor: default; }
      button.ghost { background: transparent; border: 1px solid #3a4d36; color: #9ab89a; margin-top: 8px; font-size: 13px; padding: 8px; }
      .err { color: #ff8a7a; font-size: 13px; margin-top: 8px; min-height: 18px; }
      .row { display: flex; gap: 10px; }
    </style>
    <div class="lobby">
      <h1>🀄 家人牌</h1>
      <div class="sub">类三国杀身份卡牌 · 4-10 人联机对战</div>
      <div class="card">
        <h2>创建房间</h2>
        <label>你的昵称</label>
        <input id="nickCreate" maxlength="12" placeholder="例如：小明" />
        <label>人数上限</label>
        <select id="maxPlayers" style="width:100%;background:#182218;color:#e8e8e8;border:1px solid #3a4d36;border-radius:8px;padding:10px;font-size:16px;margin-bottom:12px">
          ${[4, 5, 6, 7, 8, 9, 10].map((n) => `<option value="${n}">${n} 人</option>`).join('')}
        </select>
        <button id="btnCreate">建房</button>
        <div class="err" id="errCreate"></div>
      </div>
      <div class="card">
        <h2>加入房间</h2>
        <div class="row">
          <div style="flex:1">
            <label>你的昵称</label>
            <input id="nickJoin" maxlength="12" placeholder="例如：小红" />
          </div>
          <div style="width:130px">
            <label>房间码</label>
            <input id="roomCode" maxlength="6" placeholder="6位码" style="text-transform:uppercase" />
          </div>
        </div>
        <button id="btnJoin">加入</button>
        <div class="err" id="errJoin"></div>
      </div>
      <div id="reconnectArea"></div>
    </div>
  `;

  const $ = <T extends HTMLElement>(id: string) => root.querySelector(`#${id}`) as T;

  async function ensureConnected(): Promise<boolean> {
    try {
      await client.connect();
      return true;
    } catch (e) {
      $('errCreate').textContent = '无法连接服务器，请稍后再试';
      return false;
    }
  }

  $('btnCreate').onclick = async () => {
    const nick = ($('nickCreate') as HTMLInputElement).value.trim();
    const maxPlayers = Number(($('maxPlayers') as HTMLSelectElement).value);
    if (!nick) {
      $('errCreate').textContent = '请输入昵称';
      return;
    }
    ($('btnCreate') as HTMLButtonElement).disabled = true;
    if (!(await ensureConnected())) {
      // 连接失败要恢复可点击，否则用户永远无法重试
      ($('btnCreate') as HTMLButtonElement).disabled = false;
      return;
    }
    try {
      const creds = await client.createRoom(nick, maxPlayers);
      setState({ screen: 'room', myPlayerId: creds.playerId, myNickname: nick });
    } catch (e) {
      $('errCreate').textContent = String((e as Error).message);
      ($('btnCreate') as HTMLButtonElement).disabled = false;
    }
  };

  $('btnJoin').onclick = async () => {
    const nick = ($('nickJoin') as HTMLInputElement).value.trim();
    const code = ($('roomCode') as HTMLInputElement).value.trim().toUpperCase();
    if (!nick || !code) {
      $('errJoin').textContent = '请输入昵称和房间码';
      return;
    }
    ($('btnJoin') as HTMLButtonElement).disabled = true;
    if (!(await ensureConnected())) {
      // 连接失败要恢复可点击，否则用户永远无法重试
      ($('btnJoin') as HTMLButtonElement).disabled = false;
      return;
    }
    try {
      const creds = await client.joinRoom(code, nick);
      setState({ screen: 'room', myPlayerId: creds.playerId, myNickname: nick });
    } catch (e) {
      $('errJoin').textContent = String((e as Error).message);
      ($('btnJoin') as HTMLButtonElement).disabled = false;
    }
  };

  // 有历史会话 → 提供重连入口（sessionStorage：仅本窗口自己的会话）
  if (creds) {
    const area = $('reconnectArea');
    area.innerHTML = `
      <div class="card">
        <h2>恢复对局</h2>
        <div style="font-size:13px;color:#9ab89a;margin-bottom:10px">本窗口检测到房间 ${creds.roomCode} 的会话（${creds.nickname}）</div>
        <button id="btnReconnect">重连回房</button>
        <div class="err" id="errReconnect"></div>
      </div>
    `;
    area.querySelector('#btnReconnect')?.addEventListener('click', async () => {
      if (!(await ensureConnected())) return;
      try {
        const { room } = await client.reconnect();
        const screen = room.phase === 'playing' || room.phase === 'starting' ? 'game' : room.phase === 'ended' ? 'end' : 'room';
        setState({ screen, myPlayerId: creds.playerId, myNickname: creds.nickname, room });
      } catch (e) {
        area.querySelector('#errReconnect')!.textContent = String((e as Error).message);
      }
    });
  }

  // 多窗口联调：显示最近房间码，方便新窗口一键填入
  const lastRoom = loadLastRoom();
  if (lastRoom) {
    ($('roomCode') as HTMLInputElement).value = lastRoom;
    const hint = document.createElement('div');
    hint.style.cssText = 'font-size:12px;color:#7ec850;margin-top:-8px;margin-bottom:10px';
    hint.textContent = `检测到本机有房间 ${lastRoom}，已自动填入房间码`;
    ($('roomCode') as HTMLInputElement).after(hint);
  }
}
