// ============================================================
// 剧情推进口径（StoryDirector 与 storyNodes 共用，避免循环依赖）
// - 剧情进度 = 当日进度与成长进度取较大值，成长快的玩家不会一直卡在第一幕
// - 达标判定与通关判定同口径（等级 + 净资产）
// ============================================================
import type { GameState } from '../types';
import { computeNetWorth } from './valuation';

/** 是否已达到本局经营目标（等级 + 净资产） */
export function isGoalReached(
  state: Pick<GameState, 'goal' | 'player' | 'inventory' | 'loans'>,
): boolean {
  if (!state.goal) return false;
  return (
    state.player.shopLevel >= state.goal.shopLevel &&
    computeNetWorth(state) >= state.goal.netWorth
  );
}

/** 剧情进度（0~1）：按天进度与店铺等级进度取较大值 */
export function getStoryProgress(state: GameState): number {
  const goalDay = state.goal?.day ?? 180;
  const dayProgress = state.player.day / goalDay;
  const goalLevel = state.goal?.shopLevel ?? 1;
  const levelProgress = goalLevel > 1
    ? (state.player.shopLevel - 1) / (goalLevel - 1)
    : 0;
  return Math.min(1, Math.max(dayProgress, Math.min(1, Math.max(0, levelProgress)) * 0.85));
}
