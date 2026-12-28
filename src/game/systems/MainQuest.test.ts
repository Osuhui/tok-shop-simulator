import { describe, expect, it } from 'vitest';
import { createTestState } from '../testFixtures';
import { deriveFlow, deriveStarterFlow } from './FlowMap';
import { deriveMainQuest } from './MainQuest';

describe('deriveMainQuest', () => {
  it('把当前流程步包装成章节、目标与推进奖励', () => {
    const state = createTestState();
    const flow = deriveFlow(state);
    const quest = deriveMainQuest(state);

    expect(quest.chapter).toMatch(/第[一二三四]章/);
    expect(quest.objective).toBe(flow.next?.step.title);
    expect(quest.panel).toBe(flow.next?.step.panel);
    expect(quest.reward).toContain('推进后');
    // 主线卡按 7 步新手关卡显示进度（详细 14 步仍在流程地图里）
    const starter = deriveStarterFlow(state);
    expect(starter.total).toBe(7);
    expect(quest.progress).toEqual({ done: starter.done, total: starter.total });
  });

  it('把最近一次剧情选择带回主线卡', () => {
    const state = createTestState({
      storyLog: [
        {
          day: 1,
          nodeId: 'open_entrepreneur',
          choiceId: 'all_in',
          act: 1,
          snapshot: { netWorth: 1000, reputation: 50, gold: 1000 },
        },
      ],
    });

    expect(deriveMainQuest(state).storyBeat).toEqual({
      title: '创业起步',
      choice: '公积金全押（+$1,500）',
      day: 1,
    });
  });
});
