import { describe, it, expect } from 'vitest';
import { createInitialTax, accrueTax, checkAudit, fileTax, getTaxPeriodStatus } from './TaxSystem';
import { createTestState } from '../testFixtures';
import type { Order } from '../types';

const order = (amount: number): Order => ({
  orderId: 'O1', productId: 'p', productName: 'p', quantity: 1, unitPrice: amount, totalAmount: amount,
  shippingCost: 0, platformFeeRate: 0, status: 'delivered', shippingType: 'self', region: 'UK',
  createdAt: 1, deadline: 3, isCOD: false, expectedPaymentDay: 2,
});

describe('TaxSystem', () => {
  it('accrueTax：UK 按 20% 计提流转税；SEA 免税不计提', () => {
    const uk = createTestState();
    uk.player.currentRegion = 'UK';
    expect(accrueTax(uk, 1, [order(1000)]).tax.taxOwed).toBeCloseTo(200, 5);

    const sea = createTestState();
    sea.player.currentRegion = 'SEA';
    expect(accrueTax(sea, 1, [order(1000)]).tax.taxOwed).toBe(0);
  });

  it('checkAudit：周期内或无欠税不累积', () => {
    const within = createTestState();
    within.tax = { ...createInitialTax(), taxOwed: 1000, lastFilingDay: 50 };
    expect(checkAudit(within, 60).triggerAudit).toBe(false); // 60-50=10 < 30 周期

    const noOwed = createTestState();
    noOwed.tax = { ...createInitialTax(), taxOwed: 0, lastFilingDay: 0 };
    expect(checkAudit(noOwed, 60).state.tax.auditRisk).toBe(0);
  });

  it('checkAudit：逾期且欠税时加收滞纳金（SEA 10%）并累积稽查风险', () => {
    const s = createTestState();
    s.tax = { ...createInitialTax(), taxOwed: 1000, lastFilingDay: 0 }; // 默认 SEA
    const { state, triggerAudit } = checkAudit(s, 30);
    expect(state.tax.latePenalty).toBeCloseTo(100, 5); // 1000 * 10%
    expect(state.tax.taxOwed).toBeCloseTo(1100, 5);
    expect(state.tax.auditRisk).toBeCloseTo(0.25, 5);
    expect(triggerAudit).toBe(false);
  });

  it('checkAudit：UK 未持 VAT 证时滞纳金 ×2（20%）', () => {
    const s = createTestState();
    s.player.currentRegion = 'UK';
    s.tax = { ...createInitialTax(), taxOwed: 1000, lastFilingDay: 0 };
    const { state } = checkAudit(s, 30);
    expect(state.tax.latePenalty).toBeCloseTo(200, 5);
  });

  it('checkAudit：同一申报周期连续多日只计一次滞纳金', () => {
    let s = createTestState();
    s.tax = { ...createInitialTax(), taxOwed: 1000, lastFilingDay: 0 };

    s = checkAudit(s, 30).state;
    expect(s.tax.taxOwed).toBe(1100);
    expect(s.tax.latePenalty).toBe(100);

    for (const day of [31, 45, 59]) {
      const result = checkAudit(s, day);
      expect(result.state.tax.taxOwed).toBe(1100);
      expect(result.state.tax.latePenalty).toBe(100);
      expect(result.triggerAudit).toBe(false);
      s = result.state;
    }

    const nextCycle = checkAudit(s, 60);
    expect(nextCycle.state.tax.taxOwed).toBe(1210);
    expect(nextCycle.state.tax.latePenalty).toBe(210);
    expect(nextCycle.triggerAudit).toBe(true);
    expect(checkAudit(nextCycle.state, 61).state.tax.taxOwed).toBe(1210);
    expect(checkAudit(nextCycle.state, 61).triggerAudit).toBe(false);
  });

  it('checkAudit：跨多个未处理周期时按周期数补计，不按天复利', () => {
    const s = createTestState();
    s.tax = { ...createInitialTax(), taxOwed: 1000, lastFilingDay: 0 };

    const { state } = checkAudit(s, 137);
    expect(state.tax.taxOwed).toBe(1464.1);
    expect(state.tax.latePenalty).toBe(464.1);
    expect(state.tax.lastPenaltyDay).toBe(120);
    expect(state.tax.auditRisk).toBe(1);
  });

  it('checkAudit：无欠税的到期周期会推进，新发生欠税不被追溯处罚', () => {
    let s = createTestState();
    s.tax = { ...createInitialTax(), taxOwed: 0, lastFilingDay: 0 };
    s = checkAudit(s, 30).state;
    expect(s.tax.lastFilingDay).toBe(30);

    s = { ...s, tax: { ...s.tax, taxOwed: 100 } };
    expect(checkAudit(s, 31).state.tax.latePenalty).toBe(0);
    expect(checkAudit(s, 60).state.tax.taxOwed).toBe(110);
  });

  it('checkAudit：兼容没有 lastPenaltyDay 的旧存档', () => {
    const s = createTestState();
    s.tax = { ...createInitialTax(), taxOwed: 1000, lastFilingDay: 50 };
    delete s.tax.lastPenaltyDay;
    expect(checkAudit(s, 80).state.tax.taxOwed).toBe(1100);
  });

  it('getTaxPeriodStatus：区分未到期、今日到期与已逾期', () => {
    const s = createTestState();
    s.tax = { ...createInitialTax(), taxOwed: 1000, lastFilingDay: 0 };

    expect(getTaxPeriodStatus(s, 29)).toMatchObject({
      status: 'upcoming', filingDay: 30, overdueDays: 0, penaltyCharged: false,
    });
    expect(getTaxPeriodStatus(s, 30)).toMatchObject({
      status: 'dueToday', filingDay: 30, overdueDays: 0, penaltyCharged: false, nextPenaltyDay: 30,
    });
    expect(getTaxPeriodStatus(s, 31)).toMatchObject({
      status: 'overdue', filingDay: 30, overdueDays: 1, penaltyCharged: false, nextPenaltyDay: 30,
    });

    const charged = checkAudit(s, 30).state;
    expect(getTaxPeriodStatus(charged, 30)).toMatchObject({
      status: 'dueToday', penaltyCharged: true, nextPenaltyDay: 60,
    });
  });

  it('fileTax：缴清欠税与滞纳金、清零稽查风险与周期记录', () => {
    const s = createTestState();
    s.tax = { ...createInitialTax(), taxOwed: 500, latePenalty: 100, auditRisk: 0.5, lastFilingDay: 10 };
    const ns = fileTax(s, 40);
    expect(ns.tax.taxOwed).toBe(0);
    expect(ns.tax.latePenalty).toBe(0);
    expect(ns.tax.auditRisk).toBe(0);
    expect(ns.tax.lastFilingDay).toBe(40);
    expect(ns.tax.lastPenaltyDay).toBe(40);
    expect(ns.player.gold).toBeCloseTo(s.player.gold - 500, 5);
  });
});
