/**
 * SocketInputProvider 超时语义回归（P0）。
 *
 * 覆盖：
 * - deadlineMs=null（出牌阶段不限时）不得回落到房间响应超时；
 * - 托管/取消时出牌阶段返回 end_play（返回 decline 会被引擎忽略并反复请求，形成死循环）；
 * - 弃牌类请求超时返回 decline，由引擎随机兜底弃牌；
 * - cancelAll 看门狗强制推进。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SocketInputProvider } from '../src/SocketInputProvider.js';

const EMITTER = { emitPrompt: () => {}, emitPromptCancelled: () => {} };

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('SocketInputProvider 超时语义', () => {
  it('deadlineMs=null 不装计时器（出牌阶段不限时，不回落响应超时）', async () => {
    const prompts: Record<string, unknown>[] = [];
    const provider = new SocketInputProvider(
      { emitPrompt: (_pid, payload) => prompts.push(payload), emitPromptCancelled: () => {} },
      { responseTimeoutMs: 10 },
    );
    let settled = false;
    const pending = provider.request({
      requestId: 'r1',
      playerId: 'p1',
      kind: 'play_phase',
      text: '请出牌',
      openPlay: true,
      deadlineMs: null,
      onTimeout: 'end_turn',
    });
    void pending.then(() => {
      settled = true;
    });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(settled).toBe(false); // 远超房间响应超时也不自动结束
    expect(prompts[0]?.deadlineMs).toBeNull();
    expect(prompts[0]?.deadlineAt).toBeNull();
    expect(provider.submit('r1', { type: 'end_play' })).toBe(true);
    await expect(pending).resolves.toEqual({ type: 'end_play' });
  });

  it('托管中的出牌阶段结束回合（让出事件循环后返回 end_play，不会反复 decline 死循环）', async () => {
    const provider = new SocketInputProvider(EMITTER, { responseTimeoutMs: 20_000 });
    provider.setAI('p1', true);
    const pending = provider.request({
      requestId: 'r2',
      playerId: 'p1',
      kind: 'play_phase',
      text: '请出牌',
      openPlay: true,
      deadlineMs: null,
      onTimeout: 'end_turn',
    });
    await vi.advanceTimersByTimeAsync(0); // AI 默认动作走 setTimeout(0)：避免纯 AI 微任务链饿死 I/O
    await expect(pending).resolves.toEqual({ type: 'end_play' });
  });

  it('弃牌请求超时返回 decline（引擎据此随机兜底弃牌）', async () => {
    const provider = new SocketInputProvider(EMITTER, { responseTimeoutMs: 20 });
    const pending = provider.request({
      requestId: 'd1',
      playerId: 'p1',
      kind: 'discard',
      text: '弃置 1 张手牌',
      cardChoices: ['c1', 'c2'],
      deadlineMs: 20,
      onTimeout: 'decline',
    });
    await vi.advanceTimersByTimeAsync(200);
    await expect(pending).resolves.toEqual({ type: 'respond', option: 'decline', reason: 'timeout' });
  });

  it('提交成功与超时都会发 promptCancelled（客户端据此清提示条，避免旧提示复活）', async () => {
    const cancelled: string[] = [];
    const provider = new SocketInputProvider(
      { emitPrompt: () => {}, emitPromptCancelled: (_pid, promptId) => cancelled.push(promptId) },
      { responseTimeoutMs: 20 },
    );
    // 提交成功
    const p1 = provider.request({ requestId: 'c1', playerId: 'p1', kind: 'respond', text: '是否出闪', deadlineMs: 20 });
    expect(provider.submit('c1', { type: 'respond', option: 'decline' })).toBe(true);
    await expect(p1).resolves.toEqual({ type: 'respond', option: 'decline' });
    expect(cancelled).toContain('c1');
    // 超时
    const p2 = provider.request({ requestId: 'c2', playerId: 'p1', kind: 'respond', text: '是否出闪', deadlineMs: 20 });
    await vi.advanceTimersByTimeAsync(200);
    await expect(p2).resolves.toEqual({ type: 'respond', option: 'decline', reason: 'timeout' });
    expect(cancelled).toContain('c2');
  });

  it('cancelAll 取消全部挂起提示并返回条数（看门狗强制推进）', async () => {
    const cancelled: string[] = [];
    const provider = new SocketInputProvider(
      { emitPrompt: () => {}, emitPromptCancelled: (_pid, promptId) => cancelled.push(promptId) },
      { responseTimeoutMs: 20_000 },
    );
    const p1 = provider.request({ requestId: 'w1', playerId: 'p1', kind: 'choose_cards', text: '选牌', cardChoices: ['c1'], deadlineMs: null });
    const p2 = provider.request({ requestId: 'w2', playerId: 'p2', kind: 'choose_cards', text: '选牌', cardChoices: ['c2'], deadlineMs: null });
    expect(provider.cancelAll()).toBe(2);
    expect(cancelled.sort()).toEqual(['w1', 'w2']);
    await expect(p1).resolves.toEqual({ type: 'respond', option: 'decline', reason: 'timeout' });
    await expect(p2).resolves.toEqual({ type: 'respond', option: 'decline', reason: 'timeout' });
  });
});
