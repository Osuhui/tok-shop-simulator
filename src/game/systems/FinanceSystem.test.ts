import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { FinanceSystem, applyInvestorShare, getPromotionBoost } from './FinanceSystem';
import { summarizeLedger, ledgerForDay } from '../engine/cash';
import { summarizeReceivables } from './Receivables';
import { createTestState, makeTestOrder } from '../testFixtures';
import { calculateSellPrice } from '../engine/formulas';
import { getProduct } from '../data/products';

describe('FinanceSystem.dailySettle（现金制 + 账本恒等）', () => {
  beforeEach(() => {
    // 固定随机数：关闭"退款"分支，让断言稳定
    vi.spyOn(Math, 'random').mockReturnValue(0.99);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('美国首批订单 7 天加速回款，后续订单恢复区域正常账期', () => {
    const state = createTestState({
      difficultyId: 'easy',
      player: { ...createTestState().player, currentRegion: 'US', day: 1, totalRevenue: 0 },
      inventory: [{
        productId: 'prod_stanup_cup',
        quantity: 100,
        inboundQuantity: 0,
        warehouseType: 'self',
        isListed: true,
        sellingPrice: 30,
      }],
    });

    const firstBatch = FinanceSystem.generateOrganicOrders(state, 1);
    expect(firstBatch.length).toBeGreaterThan(0);
    expect(firstBatch.every((order) => order.expectedPaymentDay === 8)).toBe(true);

    const later = FinanceSystem.generateOrganicOrders({ ...state, orders: firstBatch }, 2);
    expect(later.length).toBeGreaterThan(0);
    expect(later.every((order) => order.expectedPaymentDay === 22)).toBe(true);
  });

  it('高价降低自然成交，市场参考价保持中性', () => {
    const product = getProduct('prod_stanup_cup')!;
    const base = createTestState({
      difficultyId: 'easy',
      player: { ...createTestState().player, day: 10 },
      orders: [makeTestOrder({ orderId: 'existing' })],
      inventory: [{
        productId: product.id, quantity: 1000, inboundQuantity: 0,
        warehouseType: 'self', isListed: true, sellingPrice: 30,
      }],
    });
    vi.mocked(Math.random).mockReturnValue(0.99);
    const neutralState = {
      ...base,
      inventory: [{ ...base.inventory[0], sellingPrice: calculateSellPrice(product, 'SEA', 5) }],
    };
    const neutral = FinanceSystem.generateOrganicOrders(neutralState, 10);
    const expensive = FinanceSystem.generateOrganicOrders({
      ...neutralState,
      inventory: [{ ...neutralState.inventory[0], sellingPrice: calculateSellPrice(product, 'SEA', 5) * 1.5 }],
    }, 10);
    const unpriced = FinanceSystem.generateOrganicOrders({
      ...base,
      inventory: [{ ...base.inventory[0], sellingPrice: undefined }],
    }, 10);

    expect(neutral.length).toBeGreaterThan(0);
    expect(expensive.length).toBeLessThan(neutral.length);
    expect(unpriced.length).toBe(neutral.length);

    // SEO 月度订阅：自然流量 +20%，同一价格同一随机种子下订单更多
    const withSeo = {
      ...neutralState,
      campaigns: [{ id: 'cmp-seo', type: 'seo' as const, spend: 200, startedDay: 5, durationDays: 999, monthly: true }],
    };
    const seoOrders = FinanceSystem.generateOrganicOrders(withSeo, 10);
    expect(seoOrders.length).toBeGreaterThan(neutral.length);
    expect(seoOrders.length).toBeLessThanOrEqual(Math.ceil(neutral.length * 1.3));
  });

  it('默认 20% 促销有小数期望增量，50% 保留原概率上限', () => {
    expect(getPromotionBoost(20)).toBe(0.28);
    expect(getPromotionBoost(50)).toBe(0.7);
  });

  it('促销从次日开始按完整持续天数计费', () => {
    const state = createTestState({
      promotions: [{
        id: 'promo-1',
        productId: 'prod_stanup_cup',
        warehouseType: 'self',
        discountPercent: 20,
        startedDay: 10,
        durationDays: 3,
        costPerDay: 2,
      }],
    });

    for (const day of [10, 14]) {
      const { state: next } = FinanceSystem.dailySettle(state, [], [], day);
      expect(next.cashLedger.filter(entry => entry.kind === 'marketing')).toHaveLength(0);
    }
    for (const day of [11, 12, 13]) {
      const { state: next } = FinanceSystem.dailySettle(state, [], [], day);
      expect(next.cashLedger.filter(entry => entry.kind === 'marketing')).toHaveLength(1);
    }
  });

  it('在途应收汇总运输中和已签收未支付订单，不包含待发货与已支付', () => {
    const state = createTestState({
      player: { ...createTestState().player, day: 5 },
      orders: [
        makeTestOrder({ orderId: 'S', status: 'shipped', paid: false, totalAmount: 100, expectedPaymentDay: 9 }),
        makeTestOrder({ orderId: 'T', status: 'inTransit', paid: false, totalAmount: 200, expectedPaymentDay: 7 }),
        makeTestOrder({ orderId: 'D', status: 'delivered', paid: false, totalAmount: 300, expectedPaymentDay: 8 }),
        makeTestOrder({ orderId: 'P', status: 'pending', paid: false, totalAmount: 400, expectedPaymentDay: 6 }),
        makeTestOrder({ orderId: 'PAID', status: 'delivered', paid: true, totalAmount: 500, expectedPaymentDay: 6 }),
      ],
    });

    expect(summarizeReceivables(state)).toMatchObject({
      count: 3,
      totalAmount: 600,
      earliestPaymentDay: 7,
      latestPaymentDay: 9,
      daysUntilEarliest: 2,
    });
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

  it('融资契约只分出 30% 正利润，亏损不由投资人承担', () => {
    const base = createTestState({
      player: { ...createTestState().player, day: 4 },
      cashLedger: [{ day: 5, kind: 'orderRevenue', amount: 1000 }],
    });
    const normal = FinanceSystem.dailySettle(base, [], [], 5);
    const investedState = applyInvestorShare(
      FinanceSystem.dailySettle(
        { ...base, pact: { kind: 'investor', share: 0.3, sinceDay: 4, note: '融资' } },
        [],
        [],
        5,
      ).state,
      5,
    );
    const invested = summarizeLedger(ledgerForDay(investedState, 5));

    expect(invested.netProfit).toBeCloseTo(normal.report.netProfit * 0.7, 2);
    expect(invested.expenses.investorShare).toBeCloseTo(normal.report.netProfit * 0.3, 2);

    const lossState = applyInvestorShare(
      FinanceSystem.dailySettle(
        { ...base, cashLedger: [], pact: { kind: 'investor', share: 0.3, sinceDay: 4, note: '融资' } },
        [],
        [],
        5,
      ).state,
      5,
    );
    const loss = summarizeLedger(ledgerForDay(lossState, 5));
    expect(loss.expenses.investorShare ?? 0).toBe(0);
    expect(loss.netProfit).toBeLessThan(0);
  });
});
