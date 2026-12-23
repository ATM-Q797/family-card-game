/**
 * 界面路由判定（纯函数，便于回归测试）。
 *
 * 刷新/重连存在竞态：room/view 已恢复但 screen 可能还停在 lobby，
 * 此时服务端补发的挂起提示不能被丢弃，必须把界面切回对局屏。
 */
import type { RoomSummary } from './view';

export type AppScreen = 'lobby' | 'room' | 'characterSelect' | 'game' | 'end';

/** 依据房间阶段决定恢复后的屏幕 */
export function screenForRoomPhase(phase: RoomSummary['phase'] | undefined): AppScreen {
  if (phase === 'playing' || phase === 'starting') return 'game';
  if (phase === 'ended') return 'end';
  return 'room';
}

/** 非选角提示是否应把界面切回对局屏（选角提示由选角屏自己处理） */
export function shouldEnterGameForPrompt(kind: string, screen: AppScreen, hasSession: boolean): boolean {
  if (kind === 'choose_character') return false;
  return screen !== 'game' && hasSession;
}
