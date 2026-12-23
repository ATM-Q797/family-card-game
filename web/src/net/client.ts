/**
 * 网络层 —— socket.io 客户端封装。
 *
 * 职责（设计文档 §6.1）：
 * - 连接服务端、封装全部 C→S 消息（带 ack 超时）；
 * - S→C 事件分发（订阅制）；
 * - view 单调递增 seq 防乱序（丢弃过期视图）；
 * - 本地持久化 token/roomCode（localStorage），支持断线重连。
 */
import { io, type Socket } from 'socket.io-client';
import type { PlayerAction } from '@jiarenpai/shared';
import type { GameView, RoomSummary, PromptPayload, GameEndSummary } from './view';
export type { GameView, RoomSummary, PromptPayload, GameEndSummary };

/** 服务端地址：开发按页面主机名推导（手机访问 vite 页面时 socket 同样指向该 IP），生产同源 */
export const SERVER_URL =
  import.meta.env.VITE_SERVER_URL ??
  (import.meta.env.DEV ? `http://${window.location.hostname}:3000` : window.location.origin);

/** 会话凭证（localStorage 持久化，重连用） */
export interface Credentials {
  roomCode: string;
  playerId: string;
  token: string;
  nickname: string;
}

const STORAGE_KEY = 'jiarenpai_session';
const LAST_ROOM_KEY = 'jiarenpai_last_room';

export function loadCredentials(): Credentials | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw) as Credentials;
    // 意外关闭/刷新后 sessionStorage 可能仍在；浏览器被杀则回退 localStorage（最后会话）
    const rawLs = localStorage.getItem(STORAGE_KEY);
    return rawLs ? (JSON.parse(rawLs) as Credentials) : null;
  } catch {
    return null;
  }
}

export function saveCredentials(c: Credentials): void {
  // sessionStorage：每个浏览器窗口/标签页独立 —— 支持同一电脑多窗口各扮演一名玩家（P4 联调）
  sessionStorage.setItem(STORAGE_KEY, JSON.stringify(c));
  // localStorage 兜底：窗口意外全部关闭后仍可恢复（恢复时若与当前窗口会话冲突，服务端按 token 顶替）
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(c));
  } catch {}
}

export function clearCredentials(): void {
  sessionStorage.removeItem(STORAGE_KEY);
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {}
}

/** 最近一次房间码（localStorage 跨窗口共享，供新窗口快速加入） */
export function saveLastRoom(roomCode: string): void {
  try {
    localStorage.setItem(LAST_ROOM_KEY, roomCode);
  } catch {}
}

export function loadLastRoom(): string | null {
  try {
    return localStorage.getItem(LAST_ROOM_KEY);
  } catch {
    return null;
  }
}

/** 事件表（socket.io S→C） */
interface EventMap {
  hello: { message: string; time: number };
  roomUpdate: RoomSummary;
  roomDissolved: { roomCode: string };
  gameStart: { roomCode: string; players: string[] };
  view: GameView;
  prompt: PromptPayload;
  promptCancelled: { promptId: string };
  gameEvent: { type: string; data: unknown };
  gameEnd: GameEndSummary;
  rematchPrompt: { fromPlayerId: string };
  error: { code?: string; message: string };
  /** 连接状态变化（断线提示条用） */
  connState: { online: boolean; reason?: string };
}

type Handler<T> = (payload: T) => void;

export class GameClient {
  private socket: Socket | null = null;
  private handlers = new Map<keyof EventMap, Set<Handler<never>>>();
  private lastViewSeq = 0;
  private creds: Credentials | null = null;

  /** 当前连接状态 */
  connected = false;

  on<K extends keyof EventMap>(event: K, handler: Handler<EventMap[K]>): () => void {
    let set = this.handlers.get(event);
    if (!set) {
      set = new Set();
      this.handlers.set(event, set);
    }
    set.add(handler as Handler<never>);
    return () => set!.delete(handler as Handler<never>);
  }

  private emitLocal<K extends keyof EventMap>(event: K, payload: EventMap[K]): void {
    const set = this.handlers.get(event);
    if (set) for (const h of set) (h as Handler<EventMap[K]>)(payload);
  }

  connect(): Promise<void> {
    if (this.socket?.connected) return Promise.resolve();
    return new Promise((resolve, reject) => {
      this.socket = io(SERVER_URL, { transports: ['websocket'] });
      const s = this.socket;
      let firstConnect = true;
      s.on('connect', async () => {
        this.connected = true;
        this.emitLocal('connState', { online: true });
        if (!firstConnect && this.creds) {
          // 断线自动重连（socket.io 重连是新 socket.id）：重新绑定座位并恢复挂起提示
          try {
            const r = await this.request<{ room: RoomSummary; view: GameView | null; error?: string }>('reconnect', {
              roomCode: this.creds.roomCode,
              token: this.creds.token,
            });
            if (!r.error) {
              if (r.view && r.view.seq > this.lastViewSeq) this.lastViewSeq = r.view.seq;
              this.emitLocal('roomUpdate', r.room);
              if (r.view) this.emitLocal('view', r.view);
            }
          } catch {
            // 重连绑定失败不阻塞：玩家仍可用 lobby 的"重连回房"
          }
        }
        firstConnect = false;
        resolve();
      });
      s.on('connect_error', (err: Error) => {
        if (!this.connected) reject(err);
      });
      s.on('disconnect', (reason) => {
        this.connected = false;
        this.emitLocal('connState', { online: false, reason: String(reason) });
      });
      for (const event of Object.keys(EventMapShape) as (keyof EventMap)[]) {
        s.on(event, (payload: EventMap[typeof event]) => {
          // view 单调 seq 防乱序：过期视图直接丢弃
          if (event === 'view') {
            const view = payload as GameView;
            if (view.seq <= this.lastViewSeq) return;
            this.lastViewSeq = view.seq;
          }
          this.emitLocal(event, payload);
        });
      }
    });
  }

  disconnect(): void {
    this.socket?.disconnect();
    this.socket = null;
    this.connected = false;
  }

  /** 带 ack 的请求（8s 超时兜底） */
  private request<T>(event: string, msg: Record<string, unknown> = {}): Promise<T> {
    return new Promise((resolve, reject) => {
      if (!this.socket?.connected) {
        reject(new Error('未连接服务端'));
        return;
      }
      const timer = setTimeout(() => reject(new Error(`${event} 请求超时`)), 8000);
      this.socket.emit(event, msg, (r: unknown) => {
        clearTimeout(timer);
        resolve(r as T);
      });
    });
  }

  /** 建房 */
  async createRoom(nickname: string, maxPlayers: number): Promise<Credentials> {
    const r = await this.request<{ roomCode: string; playerId: string; token: string; error?: string }>('createRoom', {
      nickname,
      maxPlayers,
    });
    if (r.error) throw new Error(r.error);
    this.creds = { roomCode: r.roomCode, playerId: r.playerId, token: r.token, nickname };
    saveCredentials(this.creds);
    saveLastRoom(r.roomCode);
    return this.creds;
  }

  /** 加入房间 */
  async joinRoom(roomCode: string, nickname: string): Promise<Credentials> {
    const r = await this.request<{ roomCode: string; playerId: string; token: string; error?: string }>('join', {
      roomCode,
      nickname,
    });
    if (r.error) throw new Error(r.error);
    this.creds = { roomCode, playerId: r.playerId, token: r.token, nickname };
    saveCredentials(this.creds);
    saveLastRoom(roomCode);
    return this.creds;
  }

  /** 断线重连（凭 token）；已结束的对局会带回结算摘要，供刷新后恢复结算屏 */
  async reconnect(): Promise<{ room: RoomSummary; view: GameView | null; gameEnd: GameEndSummary | null }> {
    const creds = this.creds ?? loadCredentials();
    if (!creds) throw new Error('无本地会话');
    this.creds = creds;
    const r = await this.request<{
      room: RoomSummary;
      view: GameView | null;
      gameEnd: GameEndSummary | null;
      error?: string;
    }>('reconnect', {
      roomCode: creds.roomCode,
      token: creds.token,
    });
    if (r.error) throw new Error(r.error);
    if (r.view && r.view.seq > this.lastViewSeq) this.lastViewSeq = r.view.seq;
    return { room: r.room, view: r.view, gameEnd: r.gameEnd ?? null };
  }

  setReady(ready: boolean): void {
    void this.request('ready', { ready });
  }

  async startGame(config?: { responseTimeoutMs?: number; playPhaseTimeoutMs?: number | null }): Promise<{ error?: string }> {
    return this.request('start', { config });
  }

  submitAction(promptId: string, action: PlayerAction, onAck?: (err?: string) => void): void {
    this.socket?.emit('action', { promptId, action }, (r: unknown) => {
      const err = (r as { error?: string } | undefined)?.error;
      onAck?.(err);
    });
  }

  rematch(): Promise<{ error?: string; started?: boolean }> {
    return this.request('rematch');
  }

  /** 退出房间（大厅阶段）；返回后需清本地凭据 */
  leaveRoom(): Promise<{ error?: string; dissolved?: boolean }> {
    return this.request('leave', {});
  }
}

const EventMapShape: Record<keyof EventMap, true> = {
  hello: true,
  roomUpdate: true,
  roomDissolved: true,
  gameStart: true,
  view: true,
  prompt: true,
  promptCancelled: true,
  gameEvent: true,
  gameEnd: true,
  rematchPrompt: true,
  error: true,
  connState: true,
};

/** 全局单例 */
export const client = new GameClient();
