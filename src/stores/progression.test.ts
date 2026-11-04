// ============================================================
// 通关与终止条件：目标期限必须真正生效（P0-4）
// ============================================================
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { useGameStore } from './gameStore';

function startGame() {
  useGameStore.getState().initNewGame({ identityId: 'entrepreneur', difficultyId: 'normal', region: 'UK' });
  return useGameStore.getState();
}

describe('通关 / 破产判定', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('超过目标期限未达标：结束原因是 deadline，而不是继续无限玩', () => {
    const s = startGame();
    const goal = s.goal!;
    useGameStore.setState({
      player: { ...s.player, day: goal.day, gold: 300 },
      orders: [],
      inventory: [],
    });

    useGameStore.getState().skipToNextDay();

    const after = useGameStore.getState();
    expect(after.gamePhase).toBe('gameOver');
    expect(after.endReason).toBe('deadline');
  });

  it('期限内达标：判定为通关', () => {
    const s = startGame();
    const goal = s.goal!;
    useGameStore.setState({
      player: { ...s.player, day: goal.day - 1, shopLevel: goal.shopLevel, gold: goal.netWorth * 2 },
      orders: [],
      inventory: [],
      loans: [],
    });

    useGameStore.getState().skipToNextDay();
    vi.advanceTimersByTime(300);

    expect(useGameStore.getState().gamePhase).toBe('victory');
  });

  it('破产优先于通关：同一天资金见底即结束', () => {
    const s = startGame();
    const goal = s.goal!;
    useGameStore.setState({
      player: { ...s.player, day: goal.day - 1, shopLevel: goal.shopLevel, gold: -600 },
      orders: [],
      inventory: [],
      loans: [],
    });

    useGameStore.getState().skipToNextDay();

    expect(useGameStore.getState().gamePhase).toBe('gameOver');
    expect(useGameStore.getState().endReason).toBe('bankrupt');
  });
});
