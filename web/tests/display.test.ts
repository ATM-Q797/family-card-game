/**
 * 显示层纯函数回归（第五轮）。
 *
 * 覆盖：中央区亮牌过滤（提示切换后不残留）、日志合并去重、系统事件文案、结算标题去重。
 */
import { describe, expect, it } from 'vitest';
import { endScreenText, formatSystemEvent, mergeLogLines, pickableProcessingCards } from '../src/net/display';

describe('显示层纯函数', () => {
  it('中央区只展示当前提示可选的亮牌（提示切换后上一轮亮牌不可见）', () => {
    const cards = [{ cardId: 'a' }, { cardId: 'b' }];
    expect(pickableProcessingCards(cards, ['a'])).toEqual([{ cardId: 'a' }]);
    expect(pickableProcessingCards(cards, undefined)).toEqual([]);
    expect(pickableProcessingCards(cards, [])).toEqual([]);
  });

  it('引擎日志与系统日志合并去重', () => {
    expect(mergeLogLines(['a', 'b'], ['b', '看门狗：强制推进'])).toEqual(['a', 'b', '看门狗：强制推进']);
  });

  it('系统事件转日志：托管/看门狗可显示，普通引擎日志不重复消费', () => {
    const players = [{ playerId: 'p1', playerName: '小明' }];
    expect(formatSystemEvent({ type: 'ai_mode', data: { playerId: 'p1', isAI: true } }, players)).toBe('小明 进入托管');
    expect(formatSystemEvent({ type: 'ai_mode', data: { playerId: 'p1', isAI: false } }, players)).toBe('小明 恢复操作');
    expect(formatSystemEvent({ type: 'log', data: { line: '看门狗：90s 无进展，已强制推进 1 条挂起操作' } }, players)).toContain(
      '看门狗',
    );
    expect(formatSystemEvent({ type: 'log', data: { line: '小明 弃置了 2 张手牌' } }, players)).toBeNull();
  });

  it('结算标题与描述不重复：maxTurns 中止 / 判平 / 正常胜负', () => {
    const maxTurns = endScreenText({ winnerCamp: null, winnerDescription: '达到最大回合数（测试/演示终止）' });
    expect(maxTurns.title).toBe('对局中止');
    expect(maxTurns.desc).not.toBe(maxTurns.title);

    const draw = endScreenText({ winnerCamp: null, winnerDescription: '全员离线，对局判平' });
    expect(draw.title).toBe('平局');
    expect(draw.desc).toBe('全员离线，对局判平');

    const normal = endScreenText({ winnerCamp: 'rebel', winnerDescription: '反贼获胜' });
    expect(normal.title).toContain('反贼');
    expect(normal.desc).toBe('反贼获胜');
  });
});
