import { describe, expect, it } from 'vitest';
import type { StoryLogEntry } from '../types';
import { buildStoryRecap, formatStoryEntry, groupStoryRecapByAct, storyChoiceLabel } from './StoryRecap';

function entry(
  day: number,
  nodeId: string,
  choiceId: string,
  act: 1 | 2 | 3 | 4 = 1,
): StoryLogEntry {
  return { day, nodeId, choiceId, act, snapshot: { netWorth: 1000, reputation: 50, gold: 500 } };
}

describe('StoryRecap 完整故事线', () => {
  it('按发生顺序记录所有剧情选择，并过滤结算流程节点', () => {
    const recap = buildStoryRecap([
      entry(1, 'open_entrepreneur', 'all_in', 1),
      entry(20, 'act1_first_crisis', 'accept_fine', 1),
      entry(45, 'act2_fork', 'steady', 2),
      entry(70, 'sup_exclusive', 'sign', 2),
      entry(90, 'act3_choice', 'investor', 3),
      entry(91, 'end_echo', 'view', 4),
      entry(92, 'end_newgame_plus', 'continue', 4),
    ]);

    expect(recap.map((item) => item.nodeId)).toEqual([
      'open_entrepreneur',
      'act1_first_crisis',
      'act2_fork',
      'sup_exclusive',
      'act3_choice',
    ]);
  });

  it('复用共用文案表并去掉括号里的数值说明', () => {
    const item = buildStoryRecap([entry(45, 'act2_fork', 'steady', 2)])[0];
    expect(item.nodeName).toBe('发展路线抉择');
    expect(item.choiceLabel).toBe('稳健路线');
    expect(formatStoryEntry(entry(45, 'act2_fork', 'steady', 2))).toBe(
      '第 45 天 · 发展路线抉择：稳健路线',
    );
  });

  it('关系线节点没有短标签时退回节点原文，未知节点退回 id 不抛错', () => {
    const raw = storyChoiceLabel(entry(60, 'sup_exclusive', 'sign', 2));
    expect(raw.length).toBeGreaterThan(0);
    expect(raw).not.toBe('sign');

    const unknown = buildStoryRecap([entry(12, 'legacy_node', 'mystery', 2)])[0];
    expect(unknown.nodeName).toBe('legacy_node');
    expect(unknown.choiceLabel).toBe('mystery');
  });

  it('按幕分组且不返回空幕', () => {
    const recap = buildStoryRecap([
      entry(1, 'open_entrepreneur', 'all_in', 1),
      entry(45, 'act2_fork', 'expand', 2),
      entry(90, 'act3_choice', 'independent', 3),
    ]);
    const groups = groupStoryRecapByAct(recap);
    expect(groups.map((g) => g.act)).toEqual([1, 2, 3]);
    expect(groups[0].label).toBe('第一幕 · 起步');
    expect(groups[1].items[0].choiceLabel).toBe('扩张路线');
  });

  it('空日志返回空故事线', () => {
    expect(buildStoryRecap([])).toEqual([]);
    expect(buildStoryRecap(undefined)).toEqual([]);
  });
});
