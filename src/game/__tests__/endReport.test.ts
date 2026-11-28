// ============================================================
// 失败归因报告测试（P0-3 验收）
// ------------------------------------------------------------
// 硬约束："每条归因都能从 cashLedger / inventory / orders / tax 数据反推，
// 不允许写死文案"。因此这里全部用"造数据 → 必须出现对应归因"的方式验收，
// 并额外检查：没有数据问题时不能凭空生成归因。
// ============================================================
import { describe, it, expect } from 'vitest';
import { buildEndReport, deriveEndMetrics } from '../systems/EndReport';
import { createTestState } from '../testFixtures';
import { getProduct } from '../data/products';
import { calculateBreakEvenPrice } from '../systems/UnitEconomics';
import { getRegionConfig } from '../data/regions';
import type { GameState, Order, Review } from '../types';

const uk = getRegionConfig('UK');

function order(overrides: Partial<Order> = {}): Order {
  return {
    orderId: `O-${Math.random().toString(36).slice(2, 7)}`,
    productId: 'prod_stanup_cup',
    productName: '杯',
    quantity: 1,
    unitPrice: 20,
    totalAmount: 20,
    shippingCost: 2,
    platformFeeRate: 0.05,
    status: 'pending',
    shippingType: 'self',
    region: 'UK',
    createdAt: 1,
    deadline: 3,
    isCOD: false,
    expectedPaymentDay: 8,
    ...overrides,
  };
}

function review(sentiment: Review['sentiment'], id: string): Review {
  return { id, orderId: `O-${id}`, sentiment, day: 5, comment: 'x' };
}

function state(overrides: Partial<GameState> = {}): GameState {
  return createTestState({
    player: { ...createTestState().player, currentRegion: 'UK', day: 30, gold: 1000 },
    ...overrides,
  });
}

describe('EndReport 失败归因', () => {
  it('破产 + 有在途应收 → 现金流断裂归因，且证据里带真实数字', () => {
    const s = state({
      player: { ...createTestState().player, currentRegion: 'UK', gold: -120, day: 40 },
      orders: [
        order({ status: 'delivered', paid: false, expectedPaymentDay: 50, totalAmount: 300 }),
        order({ status: 'delivered', paid: false, expectedPaymentDay: 50, totalAmount: 200 }),
      ],
      inventory: [{ productId: 'prod_stanup_cup', quantity: 100, inboundQuantity: 0, warehouseType: 'self' }],
    });

    const report = buildEndReport(s, 'bankrupt');
    const attr = report.attributions.find((a) => a.id === 'bankrupt_cashflow');

    expect(attr).toBeDefined();
    expect(attr!.severity).toBe('critical');
    // 现象 / 直接原因 / 根本原因 三层都要有，且不能是空话
    expect(attr!.symptom).toContain('-120');
    expect(attr!.direct).toContain('500'); // 300 + 200 待回款
    expect(attr!.root.length).toBeGreaterThan(10);
    expect(attr!.evidence).toContain('待回款');
    expect(attr!.suggestions).toHaveLength(2);
  });

  it('到期未达标 + 连续亏损 → 目标未达成归因（直接原因指向"在亏钱"）', () => {
    const s = state({
      goal: { day: 180, shopLevel: 5, netWorth: 35000, label: '目标' },
      player: { ...createTestState().player, currentRegion: 'UK', day: 180, gold: 500 },
      metricsHistory: {
        netWorth: [500, 480, 460, 440, 420, 400, 380],
        revenue: [10, 10, 10, 10, 10, 10, 10],
        expense: [40, 40, 40, 40, 40, 40, 40],
        orders: [1, 1, 1, 1, 1, 1, 1],
      },
    });

    const report = buildEndReport(s, 'deadline');
    const attr = report.attributions.find((a) => a.id === 'deadline_target');
    expect(attr).toBeDefined();
    expect(attr!.direct).toContain('亏');
    expect(attr!.evidence).toContain('目标');
  });

  it('中途预览使用“如果今天结束”，不会误写为已经到期', () => {
    const s = state({
      goal: { day: 180, shopLevel: 5, netWorth: 35000, label: '目标' },
      player: { ...createTestState().player, currentRegion: 'UK', day: 60, gold: 500 },
    });

    const report = buildEndReport(s);
    const attr = report.attributions.find((a) => a.id === 'preview_target');
    expect(report.reason).toBe('preview');
    expect(attr).toBeDefined();
    expect(attr!.symptom).toContain('如果今天结束');
    expect(attr!.symptom).toContain('距离 Day 180');
    expect(attr!.symptom).not.toContain('到期');
  });

  it('3 张以上非 COD 取消单 → 履约/备货归因', () => {
    const s = state({
      orders: [
        order({ status: 'cancelled', isCOD: false }),
        order({ status: 'cancelled', isCOD: false }),
        order({ status: 'cancelled', isCOD: false }),
        order({ status: 'cancelled', isCOD: true }),
      ],
    });

    const report = buildEndReport(s, 'deadline');
    const attr = report.attributions.find((a) => a.id === 'overdue_cancel');
    expect(attr).toBeDefined();
    expect(attr!.evidence).toContain('3');
    expect(attr!.evidence).toContain('COD 拒收 1');
  });

  it('罚款偏高 → 合规知识缺口归因', () => {
    const s = state({
      player: { ...createTestState().player, currentRegion: 'UK', totalFines: 180 },
    });
    const report = buildEndReport(s, 'deadline');
    expect(report.attributions.some((a) => a.id === 'high_fines')).toBe(true);
  });

  it('差评率 ≥ 25% → 选品/描述归因', () => {
    const s = state({
      reviews: [
        review('negative', '1'),
        review('negative', '2'),
        review('positive', '3'),
        review('positive', '4'),
        review('neutral', '5'),
      ],
    });
    const report = buildEndReport(s, 'deadline');
    const attr = report.attributions.find((a) => a.id === 'bad_reviews');
    expect(attr).toBeDefined();
    expect(attr!.evidence).toContain('差评 2 / 评价 5');
  });

  it('稽查风险/滞纳金 → 税务规划归因', () => {
    const s = state({ tax: { ...createTestState().tax, auditRisk: 0.5 } });
    const report = buildEndReport(s, 'deadline');
    expect(report.attributions.some((a) => a.id === 'tax_risk')).toBe(true);
  });

  it('在售 SKU 售价低于真实保本价 → 定价归因，并给出差价', () => {
    const product = getProduct('prod_stanup_cup')!;
    const realBreakEven = calculateBreakEvenPrice({ product, region: uk, includeEstimated: true });
    const s = state({
      inventory: [
        {
          productId: 'prod_stanup_cup',
          quantity: 20,
          inboundQuantity: 0,
          warehouseType: 'self',
          isListed: true,
          sellingPrice: realBreakEven - 3,
        },
      ],
    });

    const report = buildEndReport(s, 'deadline');
    const attr = report.attributions.find((a) => a.id === 'below_breakeven');
    expect(attr).toBeDefined();
    expect(attr!.direct).toContain('真实保本价');
    expect(report.summary.length).toBeGreaterThan(0);

    // 把价格提上去，归因应消失
    const fixed: GameState = {
      ...s,
      inventory: [{ ...s.inventory[0], sellingPrice: realBreakEven + 5 }],
    };
    expect(buildEndReport(fixed, 'deadline').attributions.some((a) => a.id === 'below_breakeven')).toBe(false);
  });

  it('数据健康时不硬编文案：noIssueFound = true', () => {
    const s = state({
      player: { ...createTestState().player, currentRegion: 'SEA', day: 10, gold: 5000 },
      inventory: [
        {
          productId: 'prod_stanup_cup',
          quantity: 5,
          inboundQuantity: 0,
          warehouseType: 'self',
          isListed: true,
          sellingPrice: 40,
        },
      ],
    });
    const report = buildEndReport(s, 'deadline');
    expect(report.noIssueFound).toBe(true);
    expect(report.attributions).toHaveLength(0);
    expect(report.headline).toContain('没有触发');
  });

  it('每条归因都恰好 2 条建议，且证据非空（结构契约）', () => {
    const s = state({
      player: { ...createTestState().player, currentRegion: 'UK', gold: -50, totalFines: 200 },
      orders: [
        order({ status: 'cancelled' }),
        order({ status: 'cancelled' }),
        order({ status: 'cancelled' }),
      ],
      reviews: [review('negative', '1'), review('negative', '2'), review('negative', '3')],
      tax: { ...createTestState().tax, auditRisk: 0.6, latePenalty: 20 },
    });

    const report = buildEndReport(s, 'bankrupt');
    expect(report.attributions.length).toBeGreaterThan(2);
    for (const attr of report.attributions) {
      expect(attr.suggestions).toHaveLength(2);
      for (const s2 of attr.suggestions) expect(s2.length).toBeGreaterThan(4);
      expect(attr.evidence.length).toBeGreaterThan(4);
      expect(attr.symptom.length).toBeGreaterThan(4);
      expect(attr.direct.length).toBeGreaterThan(4);
      expect(attr.root.length).toBeGreaterThan(4);
    }
    // 严重问题排在前面，便于玩家先看最要命的
    expect(report.attributions[0].severity).toBe('critical');
  });

  it('指标派生：待回款统计所有已发货但未支付的运输状态', () => {
    const s = state({
      orders: [
        order({ status: 'delivered', paid: false, totalAmount: 100 }),
        order({ status: 'delivered', paid: true, totalAmount: 999 }),
        order({ status: 'shipped', paid: false, totalAmount: 200 }),
        order({ status: 'inTransit', paid: false, totalAmount: 300 }),
        order({ status: 'pending', paid: false, totalAmount: 400 }),
      ],
    });
    const m = deriveEndMetrics(s);
    expect(m.pendingReceivable).toBe(600);
    expect(m.pendingReceivableOrders).toBe(3);
  });
});
