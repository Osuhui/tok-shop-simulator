// ============================================================
// 剧情回访：3~5 天后把选择的真实后果说给玩家听（不改数值）
// ============================================================
import { describe, expect, it } from 'vitest';
import { createTestState } from '../testFixtures';
import { applyStoryFollowUps, dueStoryFollowUps, STORY_FOLLOW_UPS } from './StoryFollowUpSystem';
import { countActionableUnread } from './NotificationSystem';
import type { StoryLogEntry } from '../types';

function logEntry(day: number, nodeId: string, choiceId: string, netWorth = 1000): StoryLogEntry {
  return { day, nodeId, choiceId, act: 2, snapshot: { netWorth, reputation: 50, gold: 5000 } };
}

describe('剧情选择回访', () => {
  it('扩张抉择在 4 天后回访一次，读出规则与真实现金变化', () => {
    const state = createTestState({
      player: { ...createTestState().player, day: 14, gold: 5000 },
      storyLog: [logEntry(10, 'act2_fork', 'expand')],
      cashLedger: [
        { day: 9, kind: 'orderRevenue', amount: 999 },
        { day: 12, kind: 'orderRevenue', amount: 120 },
        { day: 13, kind: 'operating', amount: -40 },
      ],
    });

    expect(dueStoryFollowUps(state, 13)).toHaveLength(0);
    const fired = applyStoryFollowUps(state, 14);
    const message = fired.notifications[0]?.message ?? '';
    expect(fired.notifications[0]?.title).toBe('回访 · 扩张路线');
    expect(message).toContain('运营成本 ×1.25');
    expect(message).toContain('+$80.00'); // 只算选择之后：120 − 40
    expect(fired.notifications[0]?.type).toBe('info');
    expect(countActionableUnread(fired.notifications)).toBe(0);

    // 同一次选择只回访一次
    expect(applyStoryFollowUps(fired, 15).notifications).toHaveLength(1);
  });

  it('投资人回访按真实账本汇总已分出的利润', () => {
    const state = createTestState({
      player: { ...createTestState().player, day: 15, gold: 56000 },
      storyLog: [logEntry(10, 'act3_choice', 'investor', 20000)],
      cashLedger: [
        { day: 11, kind: 'investorShare', amount: -100 },
        { day: 14, kind: 'investorShare', amount: -50 },
        { day: 14, kind: 'orderRevenue', amount: 300 },
      ],
    });
    const fired = applyStoryFollowUps(state, 15);
    expect(fired.notifications[0]?.message).toContain('已分出利润 $150.00');
    expect(fired.notifications[0]?.message).toContain('+$50,000 已入账');
  });

  it('未到期的选择不回访，没有剧情日志也不产生通知', () => {
    const none = createTestState({ player: { ...createTestState().player, day: 30 } });
    expect(applyStoryFollowUps(none, 30)).toBe(none);
    const early = createTestState({
      player: { ...createTestState().player, day: 11 },
      storyLog: [logEntry(10, 'act1_first_crisis', 'accept_fine')],
    });
    expect(dueStoryFollowUps(early, 12)).toHaveLength(0);
    expect(dueStoryFollowUps(early, 13)).toHaveLength(1);
  });

  it('回访延迟都落在 3~5 天内（符合「几天后回访」设计）', () => {
    for (const def of STORY_FOLLOW_UPS) {
      expect(def.delayDays).toBeGreaterThanOrEqual(3);
      expect(def.delayDays).toBeLessThanOrEqual(5);
    }
  });
});
