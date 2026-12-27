import { describe, expect, it } from 'vitest';
import { GOALS } from '../data/goals';
import { createTestState } from '../testFixtures';
import type { GameState, StoryLogEntry } from '../types';
import { pickStoryNode, isWaitingForClosingBeat, recordStoryChoice, updatePreview } from './StoryDirector';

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

  it('第一幕分叉在 25% 进度可达且只触发一次（不依赖 first_loss）', () => {
    expect(pickStoryNode(stateAtDay(24))).toBeNull();
    const state = stateAtDay(25);
    expect(pickStoryNode(state)?.id).toBe('act1_first_crisis');
    expect(pickStoryNode(record(state, 'act1_first_crisis'))).toBeNull();
  });

  it('60% 路线分叉不依赖虚构的世界 flag，storyLog 防止跨幕重复', () => {
    const state = record(stateAtDay(60), 'act1_first_crisis');
    expect(pickStoryNode(state)?.id).toBe('act2_fork');
    const chosen = record(state, 'act2_fork');
    expect(pickStoryNode(chosen)).toBeNull();
    expect(pickStoryNode({ ...chosen, player: { ...chosen.player, day: 95 } })?.id).toBe('act3_choice');
  });

  it('90% 终局抉择、终极订单与旺季节点按顺序可达且不重复', () => {
    const prior = record(record(stateAtDay(60), 'act1_first_crisis'), 'act2_fork');
    const state = {
      ...prior,
      player: { ...prior.player, day: 90 },
    };
    expect(pickStoryNode(state)?.id).toBe('act3_choice');

    const afterChoice = record(state, 'act3_choice');
    // 临近死线（最后 30 天）不插空档：节点按原节奏立即推进，不耽误收束
    expect(pickStoryNode(afterChoice)?.id).toBe('act3_last_order');

    const afterOrder = record(afterChoice, 'act3_last_order');
    expect(pickStoryNode(afterOrder)).toBeNull();

    const seasonState = { ...afterOrder, player: { ...afterOrder.player, day: 92 } };
    expect(pickStoryNode(seasonState)?.id).toBe('act3_season');
    expect(pickStoryNode(record(seasonState, 'act3_season'))).toBeNull();
  });

  it('提前达标：剩余必出剧情按顺序补齐，终局回顾等主线走完才出现', () => {
    const base = stateAtDay(40);
    const goalState: GameState = createTestState({
      player: { ...base.player, day: 40, shopLevel: GOALS.hard.shopLevel, gold: GOALS.hard.netWorth },
      identityId: 'entrepreneur',
      goal: { ...GOALS.hard, day: 100 },
      storyLog: [],
      storyFlags: {},
    });

    let state = goalState;
    const order: Array<[string, number]> = [
      ['act1_first_crisis', 0],
      ['act2_fork', 0],
      ['act3_choice', 0],
      ['act3_last_order', 2],
      ['act3_season', 2],
      ['end_echo', 0],
    ];
    for (const [expected, gap] of order) {
      if (gap > 0) {
        // 收束节点要等间隔；这段空档里 hasPendingStoryBeat 仍为 true，通关判定不会提前放行
        expect(pickStoryNode(state)).toBeNull();
        expect(isWaitingForClosingBeat(state)).toBe(true);
        state = { ...state, player: { ...state.player, day: state.player.day + gap } };
        expect(isWaitingForClosingBeat(state)).toBe(false);
      }
      const picked = pickStoryNode(state);
      expect(picked?.id).toBe(expected);
      state = record(state, expected);
    }
    const endPlus = pickStoryNode({ ...state, storyFlags: { reviewed: true } });
    expect(endPlus?.id).toBe('end_newgame_plus');
  });

  it('预告也以 storyLog 判断是否已完成', () => {
    const state = stateAtDay(54);
    expect(updatePreview(state).upcoming?.nodeId).toBe('act2_fork');
    expect(updatePreview(record(state, 'act2_fork')).upcoming).toBeUndefined();
  });
});
