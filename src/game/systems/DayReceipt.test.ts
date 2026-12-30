import { describe, expect, it } from 'vitest';
import type { CashEntry } from '../types';
import { buildDayReceipt, formatReceiptText } from './DayReceipt';
import { createTestState } from '../testFixtures';
import { buildReceiptForDay } from './DayReceipt';

const entries = (list: Array<Omit<CashEntry, 'day'>>): CashEntry[] =>
  list.map((entry) => ({ ...entry, day: 12 }));

describe('每日经营小票', () => {
  it('聚合收入、支出、退款与现金净变动', () => {
    const receipt = buildDayReceipt(
      entries([
        { kind: 'orderRevenue', amount: 120 },
        { kind: 'otherRevenue', amount: 5 },
        { kind: 'shipping', amount: -18 },
        { kind: 'platformFee', amount: -6 },
        { kind: 'refund', amount: -10 },
        { kind: 'loanIn', amount: 300 },
        { kind: 'taxCollected', amount: 12 },
      ]),
      12,
    );
    expect(receipt.hasActivity).toBe(true);
    expect(receipt.revenue).toBe(125);
    expect(receipt.refunds).toBe(10);
    expect(receipt.totalExpenses).toBe(34);
    expect(receipt.netProfit).toBe(91);
    expect(receipt.profitable).toBe(true);
    // 支出按金额从大到小，退款排在最前
    expect(receipt.expenses.map((e) => e.kind)).toEqual(['refund', 'shipping', 'platformFee']);
    expect(receipt.extras.loansIn).toBe(300);
    expect(receipt.extras.taxCollected).toBe(12);
    expect(receipt.cashDelta).toBe(403);
  });

  it('无流水的一天返回空小票且文案说明', () => {
    const receipt = buildDayReceipt([], 3);
    expect(receipt.hasActivity).toBe(false);
    expect(receipt.netProfit).toBe(0);
    expect(formatReceiptText(receipt)).toContain('今天还没有现金流水');
  });

  it('文本小票包含关键行与正负号', () => {
    const receipt = buildDayReceipt(
      entries([
        { kind: 'orderRevenue', amount: 80 },
        { kind: 'sourcing', amount: -100 },
      ]),
      12,
    );
    const text = formatReceiptText(receipt);
    expect(text).toContain('TokShop 经营小票 · Day 12');
    expect(text).toContain('经营收入  +$80.00');
    expect(text).toContain('采购  -$100.00');
    expect(text).toContain('经营亏损  -$20.00');
    expect(text).toContain('现金净变动  -$20.00');
  });

  it('从状态取指定日流水', () => {
    const base = createTestState();
    const state = createTestState({
      cashLedger: [
        { day: 11, kind: 'orderRevenue', amount: 50 },
        { day: 12, kind: 'orderRevenue', amount: 70 },
        { day: 12, kind: 'operating', amount: -9 },
      ],
      player: { ...base.player, day: 12 },
    });
    const receipt = buildReceiptForDay(state, 12);
    expect(receipt.revenue).toBe(70);
    expect(receipt.totalExpenses).toBe(9);
    expect(receipt.netProfit).toBe(61);
  });
});
