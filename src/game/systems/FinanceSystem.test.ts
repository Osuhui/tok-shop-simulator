import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { FinanceSystem } from './FinanceSystem';
import { createTestState, makeTestOrder } from '../testFixtures';

describe('FinanceSystem.dailySettle（现金制 + 账本恒等）', () => {
  beforeEach(() => {
    // 固定随机数：关闭"退款"分支，让断言稳定
    vi.spyOn(Math, 'random').mockReturnValue(0.99);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('回款、代收税金、平台佣金都落在账本上，且 netProfit 与现金变动自洽', () => {
    const order = makeTestOrder({ quantity: 3, totalAmount: 30, taxAmount: 6, platformFeeRate: 0.05 });
    const state = createTestState({
      orders: [order],
      player: { ...createTestState().player, day: 5 },
    });
    const goldBefore = state.player.gold;

    const { state: next, report } = FinanceSystem.dailySettle(state, state.orders, [], 5);

    // 营收不含代收税金；税金进负债
    expect(report.revenue.orderPayments).toBeCloseTo(30, 2);
    expect(next.tax.taxOwed).toBeCloseTo(6, 2);
    expect(report.expenses.platformFees).toBeCloseTo(1.5, 2);

    // 恒等式 1：现金变动 == 账本净额
    expect(next.player.gold - goldBefore).toBeCloseTo(report.cashDelta, 2);

    // 恒等式 2：经营利润 + 融资净额 + 代收代缴净额 == 现金变动
    const { loansIn, loansOut, penalties } = report.financing;
    expect(
      report.netProfit + loansIn - loansOut - penalties + report.tax.collected - report.tax.paid,
    ).toBeCloseTo(report.cashDelta, 2);
  });

  it('采购成本与运费不在结算日重复计入（它们发生在购买/发货当日）', () => {
    const order = makeTestOrder({ quantity: 3, totalAmount: 30 });
    const state = createTestState({ orders: [order] });
    const { report } = FinanceSystem.dailySettle(state, state.orders, [], 5);
    expect(report.expenses.sourcing).toBe(0);
    expect(report.expenses.shipping).toBe(0);
  });

  it('已结算(paid)订单不再重复计入收入与成本', () => {
    const order = makeTestOrder({ paid: true });
    const state = createTestState({ orders: [order] });
    const { report, paymentReceived } = FinanceSystem.dailySettle(state, state.orders, state.inventory, 5);

    expect(paymentReceived).toBe(0);
    expect(report.revenue.orderPayments).toBe(0);
    expect(report.expenses.platformFees).toBe(0);
  });
});
