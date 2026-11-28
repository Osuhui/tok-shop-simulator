import { describe, expect, it } from 'vitest';
import { GOALS } from '../data/goals';
import { createTestState } from '../testFixtures';
import type { GameState, StoryLogEntry } from '../types';
import { pickStoryNode, recordStoryChoice, updatePreview } from './StoryDirector';

function stateAtDay(day: number, storyLog: StoryLogEntry[] = [], storyFlags: Record<string, boolean> = {}): GameState {
  const base = createTestState();
  return createTestState({
    player: { ...base.player, day },
    identityId: 'entrepreneur',
    goal: { ...GOALS.hard, day: 100 },
    storyLog,
    storyFlags,
  });
}

function record(state: GameState, nodeId: string): GameState {
  const entry = recordStoryChoice(state, nodeId, 'test');
  return { ...state, storyLog: [...state.storyLog, entry] };
}

describe('StoryDirector 剧情可达性', () => {
  it('开场节点在首次推进时出现，选择后不重复', () => {
    const state = stateAtDay(2);
    expect(pickStoryNode(state)?.id).toBe('open_entrepreneur');
    expect(pickStoryNode(record(state, 'open_entrepreneur'))).toBeNull();
  });

  it('第一次亏损后，25% 的第一幕分叉可达且只触发一次', () => {
    expect(pickStoryNode(stateAtDay(24, [], { first_loss: true }))).toBeNull();
    const state = stateAtDay(25, [], { first_loss: true });
    expect(pickStoryNode(state)?.id).toBe('act1_first_crisis');
    expect(pickStoryNode(record(state, 'act1_first_crisis'))).toBeNull();
  });

  it('60% 路线分叉不依赖虚构的世界 flag，storyLog 防止跨幕重复', () => {
    const state = stateAtDay(60, [], { act2_route_chosen: true });
    expect(pickStoryNode(state)?.id).toBe('act2_fork');
    const chosen = record(state, 'act2_fork');
    expect(pickStoryNode(chosen)).toBeNull();
    expect(pickStoryNode({ ...chosen, player: { ...chosen.player, day: 95 } })?.id).toBe('act3_choice');
  });

  it('90% 终局抉择、终极订单与旺季节点按顺序可达且不重复', () => {
    const prior = record(stateAtDay(60), 'act2_fork');
    const state = {
      ...prior,
      player: { ...prior.player, day: 90 },
      storyFlags: { act3_final_choice: true, last_order_done: true },
    };
    expect(pickStoryNode(state)?.id).toBe('act3_choice');

    const afterChoice = record(state, 'act3_choice');
    expect(pickStoryNode(afterChoice)?.id).toBe('act3_last_order');

    const afterOrder = record(afterChoice, 'act3_last_order');
    expect(pickStoryNode(afterOrder)).toBeNull();

    const seasonState = { ...afterOrder, player: { ...afterOrder.player, day: 92 } };
    expect(pickStoryNode(seasonState)?.id).toBe('act3_season');
    expect(pickStoryNode(record(seasonState, 'act3_season'))).toBeNull();
  });

  it('预告也以 storyLog 判断是否已完成', () => {
    const state = stateAtDay(54);
    expect(updatePreview(state).upcoming?.nodeId).toBe('act2_fork');
    expect(updatePreview(record(state, 'act2_fork')).upcoming).toBeUndefined();
  });
});
