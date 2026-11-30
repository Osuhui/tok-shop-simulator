// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { createTestState } from '../../game/testFixtures';
import type { GameState, MetricHistory } from '../../game/types';
import { StageReport } from '../panels/StageReport';

function stateWithMetrics(metricsHistory: MetricHistory): GameState {
  return createTestState({
    player: { ...createTestState().player, day: 137 },
    metricsHistory,
    reviews: [
      { id: 'R1', orderId: 'O1', sentiment: 'negative', day: 50, comment: '慢' },
      { id: 'R2', orderId: 'O2', sentiment: 'negative', day: 50, comment: '破损' },
      { id: 'R3', orderId: 'O3', sentiment: 'positive', day: 51, comment: '好' },
    ],
  });
}

describe('StageReport 统计口径', () => {
  it('跨窗口使用真实游戏日，并按净利润而不是营收选最佳一天', () => {
    const state = stateWithMetrics({
      days: [108, 109, 110],
      netWorth: [1000, 900, 800],
      revenue: [10_000, 9000, 8000],
      expense: [9500, 1000, 9000],
      orders: [10, 9, 8],
    });

    render(<StageReport state={state} onContinue={() => {}} onRestart={() => {}} />);

    expect(screen.getByText(/近 30 天经营利润最高的一天是第 109 天，当日经营利润 \+\$8,000/)).toBeInTheDocument();
  });

  it('旧指标没有日期时按当前游戏日回推窗口起点', () => {
    const state = stateWithMetrics({
      netWorth: [100, 90, 80],
      revenue: [100, 200, 300],
      expense: [50, 100, 400],
      orders: [1, 2, 3],
    });

    render(<StageReport state={state} onContinue={() => {}} onRestart={() => {}} />);

    expect(screen.getByText(/近 30 天经营利润最高的一天是第 136 天，当日经营利润 \+\$100/)).toBeInTheDocument();
  });

  it('全部亏损或持平时不展示盈利日', () => {
    const state = stateWithMetrics({
      days: [1, 2],
      netWorth: [100, 90],
      revenue: [100, 200],
      expense: [100, 250],
      orders: [1, 2],
    });

    render(<StageReport state={state} onContinue={() => {}} onRestart={() => {}} />);

    expect(screen.queryByText(/经营利润最高的一天/)).toBeNull();
  });

  it('展示真实利润日，差评按条数统计', () => {
    const state = stateWithMetrics({
      days: [108, 109, 110],
      netWorth: [1000, 900, 800],
      revenue: [10_000, 9000, 8000],
      expense: [9500, 1000, 9000],
      orders: [10, 9, 8],
    });

    render(<StageReport state={state} onContinue={() => {}} onRestart={() => {}} />);

    expect(screen.getByText(/近 30 天经营利润最高的一天是第 109 天，当日经营利润 \+\$8,000/)).toBeInTheDocument();
    expect(screen.getByText(/累计收到 2 条差评/)).toBeInTheDocument();
    expect(screen.queryByText(/差评拖累过.*天/)).toBeNull();
  });
});
