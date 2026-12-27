// ============================================================
// 经营指标历史：按日滚动快照，供数据看板可视化
// - 纯观测数据，不参与任何经济计算（对 sim 零影响）
// ============================================================
import type { GameState, MetricHistory } from '../types';
import { ledgerForDay, operatingRevenue, summarizeLedger } from '../engine/cash';
import { computeNetWorth } from '../engine/valuation';

export function createInitialMetricsHistory(): MetricHistory {
  return { days: [], netWorth: [], revenue: [], expense: [], orders: [] };
}

export function refreshDailyMetrics(state: GameState): {
  todayRevenue: number;
  todayExpenses: number;
  todayOrdersCount: number;
  metricsHistory: MetricHistory;
} {
  const day = state.player.day;
  const summary = summarizeLedger(ledgerForDay(state, day));
  const previous = state.metricsHistory ?? createInitialMetricsHistory();
  const revenue = Array.isArray(previous.revenue) ? previous.revenue : [];
  const length = revenue.length;
  const fit = (values: number[] | undefined): number[] => {
    const arr = Array.isArray(values) ? values : [];
    if (arr.length === length) return arr;
    if (arr.length > length) return arr.slice(-length);
    return [...Array(length - arr.length).fill(0), ...arr];
  };
  const previousDays = Array.isArray(previous.days) && previous.days.length === length
    ? previous.days
    : revenue.map((_, index) => day - length + index + 1);
  const previousNetWorth = fit(previous.netWorth);
  const previousExpense = fit(previous.expense);
  const previousOrders = fit(previous.orders);
  const sameDay = previousDays.at(-1) === day;
  const appendOrReplace = <T,>(values: T[], value: T): T[] => {
    const next = sameDay ? values.slice(0, -1) : values;
    return [...next, value].slice(-30);
  };
  const metricsHistory: MetricHistory = {
    days: appendOrReplace(previousDays, day),
    netWorth: appendOrReplace(previousNetWorth, computeNetWorth(state)),
    revenue: appendOrReplace(revenue, operatingRevenue(summary)),
    expense: appendOrReplace(previousExpense, summary.totalExpenses),
    orders: appendOrReplace(
      previousOrders,
      state.orders.filter((order) => order.createdAt === day).length,
    ),
  };

  return {
    todayRevenue: operatingRevenue(summary),
    todayExpenses: summary.totalExpenses,
    todayOrdersCount: metricsHistory.orders.at(-1) ?? 0,
    metricsHistory,
  };
}
