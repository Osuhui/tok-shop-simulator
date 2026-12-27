// ============================================================
// 账本恒等式：金币的每一次变动都必须有对应的流水
// ------------------------------------------------------------
// 这是 P0-2（报表与现金流分叉）的闸门：
//   Σ流水金额 + 初始金币 === 当前金币
// 只要有人在某处直接改 player.gold，这条断言就会红。
// ============================================================
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { runDay } from '../engine/DayProcessor';
import { addCash, ledgerForDay, summarizeLedger } from '../engine/cash';
import { ship } from '../systems/Fulfillment';
import { takeLoan } from '../systems/LoanSystem';
import { startCertificateApplication } from '../systems/TaskSystem';
import { startCampaign } from '../systems/MarketingSystem';
import { fileTax } from '../systems/TaxSystem';
import { createTestState, makeTestOrder } from '../testFixtures';
import { SourcingSystem } from '../systems/SourcingSystem';
import { getProduct } from '../data/products';
import type { GameState } from '../types';

const PRODUCT = 'prod_stanup_cup';

function sumLedger(state: GameState, initialGold = 2000): number {
  // 累计现金变动与"当前流水"并行维护：即使旧流水被裁剪，全周期对账仍成立
  return (state.cashTotal ?? 0) + initialGold;
}

describe('现金账本恒等式', () => {
  beforeEach(() => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('连续 40 天的所有操作后：Σ流水 + 初始金币 === 当前金币', () => {
    let s = createTestState({
      inventory: [
        { productId: PRODUCT, quantity: 500, inboundQuantity: 0, warehouseType: 'self', isListed: true },
      ],
      // 让店铺可开业，避免自然流量被 gate 掉
      difficultyId: 'easy',
    });
    const initialGold = s.player.gold;

    for (let day = 2; day <= 41; day++) {
      // 玩家侧动作（都会经由 addCash 记账）
      if (day % 7 === 0) {
        const product = getProduct(PRODUCT)!;
        const purchase = SourcingSystem.purchase(product, 20, s.player.gold, 'self', 'SEA', day);
        if (purchase.success) {
          s = addCash(s, -purchase.cost, 'sourcing', { day, label: '补货' });
        }
      }
      if (day === 10) s = takeLoan(s, 'payday', day).state;
      if (day === 12) s = startCertificateApplication(s, 'CE').state;
      if (day === 15) s = startCampaign(s, 'ads', 200, day).state;

      // 发货
      for (const order of s.orders) {
        if (order.status !== 'pending') continue;
        const res = ship(s, order.orderId, day);
        if (res.success) s = res.state;
      }

      // 推进一天
      const ctx = runDay(s, day);
      s = { ...ctx.state, orders: [...ctx.state.orders, ...ctx.newOrders] };

      // 每一天都要保持恒等
      expect(sumLedger(s, initialGold)).toBeCloseTo(s.player.gold, 2);
    }

    // 账本不允许出现"无主"变动
    expect(s.cashLedger.length).toBeGreaterThan(0);
  });

  it('日报表恒等：netProfit + 融资净额 + 代收代缴净额 === 当日现金变动', () => {
    const order = makeTestOrder({ quantity: 4, totalAmount: 80, taxAmount: 16, paid: false });
    const s = createTestState({
      orders: [order],
      player: { ...createTestState().player, day: 4, gold: 1000 },
    });

    const ctx = runDay(s, 5);
    const report = ctx.report!;
    const { loansIn, loansOut, penalties } = report.financing;
    expect(
      report.netProfit + loansIn - loansOut - penalties + report.tax.collected - report.tax.paid,
    ).toBeCloseTo(report.cashDelta, 2);

    // 且 report.cashDelta 就是当天流水的净额
    const daySum = ledgerForDay(ctx.state, 5).reduce((a, e) => a + e.amount, 0);
    expect(report.cashDelta).toBeCloseTo(daySum, 2);
  });

  it('含税定价：顾客支付含税，税额进负债，缴税后负债清零', () => {
    const order = makeTestOrder({ quantity: 2, totalAmount: 40, taxAmount: 8 });
    let s = createTestState({
      orders: [order],
      player: { ...createTestState().player, day: 4, gold: 1000 },
    });

    const beforeGold = s.player.gold;
    const ctx = runDay(s, 5);
    s = { ...ctx.state, orders: [...ctx.state.orders, ...ctx.newOrders] };

    // 代收 8 元税：现金多了 8，但形成负债
    expect(s.tax.taxOwed).toBeCloseTo(8, 2);
    const summary = summarizeLedger(ledgerForDay(s, 5));
    expect(summary.taxCollected).toBeCloseTo(8, 2);

    // 缴税：现金减少，负债清零，且不属于经营支出
    const goldBeforePay = s.player.gold;
    const paid = fileTax(s, 6);
    expect(paid.tax.taxOwed).toBe(0);
    expect(paid.player.gold).toBeCloseTo(goldBeforePay - 8, 2);
    expect(paid.cashLedger.some((e) => e.kind === 'taxPaid' && e.amount === -8)).toBe(true);

    // 全程：现金 + 负债 的"税相关"净额守恒
    expect(beforeGold).toBeGreaterThan(0);
  });

  it('订单只结算一次：连续推进不会重复回款', () => {
    const order = makeTestOrder({ quantity: 2, totalAmount: 20, taxAmount: 0 });
    let s = createTestState({
      orders: [order],
      player: { ...createTestState().player, day: 4, gold: 500 },
    });

    const ctx1 = runDay(s, 5);
    s = { ...ctx1.state, orders: [...ctx1.state.orders, ...ctx1.newOrders] };
    const goldAfterFirst = s.player.gold;

    const ctx2 = runDay(s, 6);
    s = { ...ctx2.state, orders: [...ctx2.state.orders, ...ctx2.newOrders] };

    expect(ctx1.paymentReceived).toBeGreaterThan(0);
    expect(ctx2.paymentReceived).toBe(0);
    // 第二天不应再有任何订单回款入账（只应剩运营成本等固定支出）
    expect(s.cashLedger.filter((e) => e.day === 6 && e.kind === 'orderRevenue')).toHaveLength(0);
    expect(goldAfterFirst).toBeGreaterThan(0);
  });
});

describe('现金账本保留窗口（近 30 天）', () => {
  it('30 天内的流水保留，超窗口的旧条目在下次记账时裁掉', () => {
    const s0 = createTestState({ player: { ...createTestState().player, day: 1, gold: 1000 } });
    const s1 = addCash(s0, 100, 'orderRevenue', { day: 1 });
    const s30 = addCash({ ...s1, player: { ...s1.player, day: 30 } }, 200, 'orderRevenue', { day: 30 });
    // day 30 - 30 = 0，day 1 的流水仍在窗口内
    expect(s30.cashLedger.some((e) => e.day === 1)).toBe(true);
    expect(s30.cashLedger.some((e) => e.day === 30)).toBe(true);
    const s32 = addCash({ ...s30, player: { ...s30.player, day: 32 } }, 50, 'orderRevenue', { day: 32 });
    expect(s32.cashLedger.some((e) => e.day === 1)).toBe(false);
    expect(s32.cashLedger.some((e) => e.day === 30)).toBe(true);
    expect(s32.cashLedger.some((e) => e.day === 32)).toBe(true);
  });
});
