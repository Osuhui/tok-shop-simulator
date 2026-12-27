import { describe, it, expect } from 'vitest';
import { createInitialMetricsHistory, refreshDailyMetrics } from './MetricsSystem';
import { createTestState, makeTestOrder } from '../testFixtures';

describe('MetricsSystem', () => {
  it('createInitialMetricsHistory：日期与四个指标序列初始为空数组', () => {
    const m = createInitialMetricsHistory();
    expect(m.days).toEqual([]);
    expect(m.netWorth).toEqual([]);
    expect(m.revenue).toEqual([]);
    expect(m.expense).toEqual([]);
    expect(m.orders).toEqual([]);
  });

  it('当日指标按最终流水与订单快照，同日刷新不重复追加', () => {
    const base = createTestState({
      player: { ...createTestState().player, day: 5 },
      metricsHistory: {
        days: [4], netWorth: [1000], revenue: [50], expense: [20], orders: [1],
      },
    });
    const state = {
      ...base,
      cashLedger: [
        { day: 5, kind: 'orderRevenue' as const, amount: 100 },
        { day: 5, kind: 'marketing' as const, amount: -30 },
      ],
      orders: [makeTestOrder({ createdAt: 5 })],
    };

    const first = refreshDailyMetrics(state);
    expect(first).toMatchObject({ todayRevenue: 100, todayExpenses: 30, todayOrdersCount: 1 });
    expect(first.metricsHistory.days).toEqual([4, 5]);

    const second = refreshDailyMetrics({
      ...state,
      cashLedger: [...state.cashLedger, { day: 5, kind: 'eventExpense', amount: -20 }],
    });
    expect(second.todayExpenses).toBe(50);
    expect(second.metricsHistory.days).toEqual([4, 5]);
    expect(second.metricsHistory.expense).toEqual([20, 50]);
  });
});
