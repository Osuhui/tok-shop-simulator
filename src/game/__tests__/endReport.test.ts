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
import { calculateBreakEvenPrice, computeUnitEconomics } from '../systems/UnitEconomics';
import { getRegionConfig } from '../data/regions';
import { addCash } from '../engine/cash';
import { BANKRUPTCY_THRESHOLD } from '../engine/formulas';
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

  it('在售 SKU 低于结算保本价 → 按真实单件亏损归因', () => {
    const product = getProduct('prod_stanup_cup')!;
    const breakEven = calculateBreakEvenPrice({ product, region: uk });
    const sellingPrice = breakEven * 0.7;
    const economics = computeUnitEconomics({ product, region: uk, sellingPrice });
    const s = state({
      inventory: [
        {
          productId: 'prod_stanup_cup',
          quantity: 20,
          inboundQuantity: 0,
          warehouseType: 'self',
          isListed: true,
          sellingPrice,
        },
      ],
    });

    const report = buildEndReport(s, 'deadline');
    const attr = report.attributions.find((a) => a.id === 'below_breakeven');
    expect(attr).toBeDefined();
    expect(attr!.direct).toContain('结算保本价');
    expect(attr!.direct).toContain(`每卖一件约亏 $${Math.abs(economics.settledGrossProfit).toFixed(2)}`);
    expect(report.attributions.some((a) => a.id === 'below_real_margin')).toBe(false);
    expect(report.summary.length).toBeGreaterThan(0);

    const fixed: GameState = {
      ...s,
      inventory: [{ ...s.inventory[0], sellingPrice: economics.realBreakEvenPrice + 5 }],
    };
    expect(buildEndReport(fixed, 'deadline').attributions.some((a) => a.id === 'below_breakeven')).toBe(false);
  });

  it('仅低于现实保本价但结算盈利 → 只警告利润缓冲，不声称每件必亏', () => {
    const product = getProduct('prod_stanup_cup')!;
    const settled = calculateBreakEvenPrice({ product, region: uk });
    const real = calculateBreakEvenPrice({ product, region: uk, includeEstimated: true });
    const sellingPrice = (settled + real) / 2;
    const s = state({
      inventory: [{
        productId: 'prod_stanup_cup', quantity: 5, inboundQuantity: 0,
        warehouseType: 'self', isListed: true, sellingPrice,
      }],
    });

    const report = buildEndReport(s, 'deadline');
    expect(report.attributions.some((a) => a.id === 'below_breakeven')).toBe(false);
    const attr = report.attributions.find((a) => a.id === 'below_real_margin');
    expect(attr?.severity).toBe('warning');
    expect(attr!.symptom).toContain('游戏结算尚未亏损');
    expect(attr!.direct).not.toContain('每卖一件');
  });

  it('预览现金 -120 不触发破产，只有达到 -500 才按资金链断裂归因', () => {
    const s = state({ player: { ...createTestState().player, currentRegion: 'UK', gold: -120, day: 40 } });
    expect(buildEndReport(s, 'preview').attributions.some((a) => a.id === 'bankrupt_cashflow')).toBe(false);

    const failed = { ...s, player: { ...s.player, gold: BANKRUPTCY_THRESHOLD } };
    expect(buildEndReport(failed, 'bankrupt').attributions.some((a) => a.id === 'bankrupt_cashflow')).toBe(true);
  });

  it('近期经营利润剔除采购流水，大额补货不会被误判成卖不动', () => {
    const s = state({ player: { ...createTestState().player, currentRegion: 'UK', gold: 1000, day: 30 } });
    const withLedger = addCash(addCash(s, 1000, 'orderRevenue', { day: 30 }), -900, 'sourcing', { day: 30 });
    expect(deriveEndMetrics(withLedger).recentDailyProfit).toBe(1000);
    expect(deriveEndMetrics(withLedger).recentProfitDays).toBe(1);
  });

  it('终局按净资产与店铺等级双目标评级，破产为 F，中途不评级', () => {
    const base = state({
      goal: { day: 180, shopLevel: 2, netWorth: 1000, label: '目标' },
      player: { ...createTestState().player, currentRegion: 'UK', day: 180, gold: 1200, shopLevel: 2 },
    });
    expect(buildEndReport(base, 'deadline').grade).toBe('A');
    expect(buildEndReport({ ...base, player: { ...base.player, shopLevel: 1 } }, 'deadline').grade).toBe('D');
    expect(buildEndReport({ ...base, player: { ...base.player, gold: -500 } }, 'bankrupt').grade).toBe('F');
    expect(buildEndReport(base, 'preview').grade).toBeUndefined();
  });

  it('通关也给出终局评价与关键抉择，而不是退化成中途预览', () => {
    const base = state({
      goal: { day: 180, shopLevel: 2, netWorth: 1000, label: '目标' },
      player: { ...createTestState().player, currentRegion: 'UK', day: 90, gold: 1200, shopLevel: 2 },
      storyLog: [
        { nodeId: 'act2_fork', choiceId: 'expand', day: 40, act: 2, snapshot: { netWorth: 1000, reputation: 50, gold: 1000 } },
        { nodeId: 'act3_choice', choiceId: 'independent', day: 88, act: 3, snapshot: { netWorth: 1500, reputation: 55, gold: 1200 } },
      ],
    });
    const report = buildEndReport(base, 'victory');
    expect(report.reason).toBe('victory');
    expect(report.grade).toBe('A');
    expect(report.summary.some((m) => m.label === '终局评价' && m.value.includes('A'))).toBe(true);
    expect(report.summary.some((m) => m.label === '关键抉择' && m.value.includes('扩张路线') && m.value.includes('保持独立'))).toBe(true);
    expect(buildEndReport(base, 'preview').summary.some((m) => m.label === '终局评价')).toBe(false);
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

  it('健康分归零关店：给出健康分归因、F 级与数据证据', () => {
    const s = state({
      player: { ...state().player, day: 40, healthScore: 0 },
      endReason: 'healthZero',
    });
    const report = buildEndReport(s, 'healthZero');
    expect(report.grade).toBe('F');
    expect(report.gradeLabel).toBe('健康分归零，平台关店');
    const rule = report.attributions.find((a) => a.id === 'health_zero_closed');
    expect(rule).toBeTruthy();
    expect(rule?.evidence).toContain('健康分 0.0');
    expect(report.attributions[0].id).toBe('health_zero_closed');
  });
});
