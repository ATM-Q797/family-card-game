/**
 * 刷新恢复路由回归（第二轮 P1）。
 *
 * 覆盖：对局中刷新后应回到对局屏；服务端补发的挂起提示不能因
 * "screen 还停在大厅/房间" 被丢弃。
 */
import { describe, expect, it } from 'vitest';
import {
  screenAfterCharacterConfirm,
  screenForRoomPhase,
  shouldClearPromptBar,
  shouldEnterGameForPrompt,
  shouldLeaveCharacterSelect,
} from '../src/net/uiRoute';

describe('刷新恢复路由', () => {
  it('按房间阶段恢复屏幕：对局中回到对局屏', () => {
    expect(screenForRoomPhase('playing')).toBe('game');
    expect(screenForRoomPhase('starting')).toBe('game');
    expect(screenForRoomPhase('lobby')).toBe('room');
    expect(screenForRoomPhase('ended')).toBe('end');
  });

  it('重连补发的对局提示不会被"不在对局屏"丢弃', () => {
    expect(shouldEnterGameForPrompt('play_phase', 'lobby', true)).toBe(true);
    expect(shouldEnterGameForPrompt('discard', 'room', true)).toBe(true);
    expect(shouldEnterGameForPrompt('choose_cards', 'lobby', true)).toBe(true);
    // 已在游戏屏：无需切换（提示条由 prompt 分支自行渲染）
    expect(shouldEnterGameForPrompt('play_phase', 'game', true)).toBe(false);
    // 选角提示交给选角屏
    expect(shouldEnterGameForPrompt('choose_character', 'lobby', true)).toBe(false);
    // 会话尚未恢复：留给恢复流程统一渲染
    expect(shouldEnterGameForPrompt('play_phase', 'lobby', false)).toBe(false);
  });

  it('选角确认后立即进入对局屏，不再依赖 choose_character 提示是否还在', () => {
    expect(screenAfterCharacterConfirm('characterSelect')).toBe('game');
    expect(screenAfterCharacterConfirm('game')).toBe('game');
    // 提交成功会发 promptCancelled 清空 prompt；但角色已分配就应离开选角屏
    expect(shouldLeaveCharacterSelect('characterSelect', '诸葛亮')).toBe(true);
    expect(shouldLeaveCharacterSelect('characterSelect', null)).toBe(false);
    expect(shouldLeaveCharacterSelect('game', '诸葛亮')).toBe(false);
  });

  it('取消/超时/提交后清空提示条 DOM（观战常驻条与选角屏除外）', () => {
    expect(shouldClearPromptBar('game', false, false)).toBe(true);
    expect(shouldClearPromptBar('game', true, false)).toBe(false); // 有提示时交给 renderPrompt
    expect(shouldClearPromptBar('game', false, true)).toBe(false); // 观战常驻条不能被覆盖
    expect(shouldClearPromptBar('characterSelect', false, false)).toBe(false);
  });
});
