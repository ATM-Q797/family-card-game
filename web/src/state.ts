/**
 * 全局 UI 状态 —— 各屏共享的最小响应式快照。
 * 原生 DOM 无框架状态管理，这里用简单的可订阅快照（模式与 net/client.ts 一致）。
 */
import type { RoomSummary, GameView, GameEndSummary, PromptPayload } from './net/view';

export interface AppState {
  screen: 'lobby' | 'room' | 'characterSelect' | 'game' | 'end';
  room: RoomSummary | null;
  myPlayerId: string | null;
  myNickname: string | null;
  /** 选角：当前是否轮到我 */
  selectingCharacter: boolean;
  view: GameView | null;
  prompt: PromptPayload | null;
  gameEnd: GameEndSummary | null;
  /** 提示倒计时截止时间戳 */
  promptDeadlineAt: number | null;
  /** 系统事件日志（看门狗/托管等走 gameEvent，不在 view.recentLogs 里） */
  systemLogs: string[];
}

type Listener = (state: AppState) => void;

const state: AppState = {
  screen: 'lobby',
  room: null,
  myPlayerId: null,
  myNickname: null,
  selectingCharacter: false,
  view: null,
  prompt: null,
  gameEnd: null,
  promptDeadlineAt: null,
  systemLogs: [],
};

const listeners = new Set<Listener>();

/** 局部更新 + 通知 */
export function setState(patch: Partial<AppState>): void {
  Object.assign(state, patch);
  for (const l of listeners) l({ ...state });
}

export function getState(): AppState {
  return { ...state };
}

export function subscribe(l: Listener): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}
