import { addCash } from '../engine/cash';
import type { GameState } from '../types';

export function claimOnboardingReward(state: GameState, day = state.player.day): GameState {
  if (
    state.onboardingRewardClaimed ||
    !state.inventory.some((item) => item.quantity > 0) ||
    !state.orders.some((order) => order.status !== 'pending') ||
    state.player.shopLevel < 2
  ) {
    return state;
  }

  return {
    ...addCash(state, 500, 'otherRevenue', { day, label: '新手引导奖励' }),
    onboardingRewardClaimed: true,
  };
}
