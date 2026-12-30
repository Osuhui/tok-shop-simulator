// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { createTestState } from '../../game/testFixtures';
import { BEST_RECORDS_KEY } from '../../game/systems/RunHistory';
import { RunComparisonCard } from './RunComparisonCard';

function victoryState(day: number, gold: number, shopLevel: number) {
  const base = createTestState();
  return createTestState({
    identityId: 'entrepreneur',
    difficultyId: 'easy',
    player: { ...base.player, currentRegion: 'SEA', day, shopLevel, gold },
    goal: { day: 150, shopLevel: 6, netWorth: 12000, label: '稳健经营' },
    endReason: 'victory',
    cashLedger: [],
    inventory: [],
    loans: [],
  });
}

describe('RunComparisonCard 结算页对比', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('首次通关显示配置、最佳纪录提示和下一局词条', () => {
    const onRestart = vi.fn();
    render(<RunComparisonCard state={victoryState(80, 18000, 6)} onRestart={onRestart} />);
    expect(screen.getByText('🏅 本局 vs 历史最佳')).toBeInTheDocument();
    expect(screen.getByText('首次通关')).toBeInTheDocument();
    expect(screen.getByText(/辞职创业者 · 轻松 · 东南亚/)).toBeInTheDocument();
    expect(screen.getByText(/原配置重开/)).toBeInTheDocument();
    expect(screen.getByText(/换一套配置/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /用这套配置再来一局/ }));
    expect(onRestart).toHaveBeenCalledTimes(1);
    expect(JSON.parse(localStorage.getItem(BEST_RECORDS_KEY) ?? '{}')).toHaveProperty('entrepreneur|easy|SEA');
  });

  it('第二局显示与本配置此前最佳的对比', () => {
    const { unmount } = render(<RunComparisonCard state={victoryState(90, 14000, 6)} />);
    unmount();
    render(<RunComparisonCard state={victoryState(70, 19000, 7)} />);
    expect(screen.getByText('刷新最佳')).toBeInTheDocument();
    expect(screen.getByText('此前最佳')).toBeInTheDocument();
    expect(screen.getByText('$19,000')).toBeInTheDocument();
    expect(screen.getByText('最佳 $14,000')).toBeInTheDocument();
    expect(screen.getByText(/通关日提前 20 天/)).toBeInTheDocument();
  });

  it('失败局不写入纪录，提示重玩词条', () => {
    const base = createTestState();
    const failed = createTestState({
      identityId: 'entrepreneur',
      difficultyId: 'easy',
      player: { ...base.player, currentRegion: 'SEA', day: 44, shopLevel: 3, gold: 0 },
      endReason: 'bankrupt',
      goal: undefined,
    });
    render(<RunComparisonCard state={failed} />);
    expect(screen.getByText('本局失败')).toBeInTheDocument();
    expect(screen.getByText(/这一局没有通关/)).toBeInTheDocument();
    expect(screen.getByText(/同一配置再来一次/)).toBeInTheDocument();
    expect(localStorage.getItem(BEST_RECORDS_KEY)).toBeNull();
  });
});
