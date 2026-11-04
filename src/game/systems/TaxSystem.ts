// ============================================================
// 税务系统：流转税（VAT / Sales Tax / GST）代收代缴
// ------------------------------------------------------------
// 口径（ADR-2）：顾客支付含税价，订单结算时把税额记入 taxOwed（代收负债），
// 申报缴税时才真正出账。因此缴税不是"凭空亏钱"，而是把代收的钱交出去。
// ============================================================
import type { GameState, Order, PlayerTaxState } from '../types';
import { getTaxRule } from '../data/taxRules';
import { addCash, round2 } from '../engine/cash';
import type { DayProcessor } from '../engine/DayProcessor';

export function createInitialTax(): PlayerTaxState {
  return {
    taxOwed: 0,
    lastFilingDay: 0,
    vatRegistered: false,
    auditRisk: 0,
    lastAuditDay: 0,
    latePenalty: 0,
  };
}

/**
 * 按订单计提流转税（权责发生制口径，供测试与离线核算使用）。
 * 每日流水线不调用它：现金制下税额在"回款"那一刻才形成负债（见 FinanceSystem）。
 */
export function accrueTax(state: GameState, _day: number, newOrders: Order[]): GameState {
  const rule = getTaxRule(state.player.currentRegion);
  if (rule.rate <= 0) return state; // 如 SEA 跨境小包豁免

  const collected = newOrders.reduce((sum, o) => sum + (o.taxAmount ?? o.totalAmount * rule.rate), 0);
  if (collected <= 0) return state;

  return {
    ...state,
    tax: { ...state.tax, taxOwed: round2(state.tax.taxOwed + collected) },
  };
}

/** 申报缴纳：清零欠税、重置稽查风险，现金经账本出账 */
export function fileTax(state: GameState, day: number): GameState {
  const owed = round2(state.tax.taxOwed);
  if (owed <= 0) {
    return { ...state, tax: { ...state.tax, latePenalty: 0, lastFilingDay: day, auditRisk: 0 } };
  }
  const paid = addCash(state, -owed, 'taxPaid', { day, label: '申报缴税' });
  return {
    ...paid,
    tax: { ...paid.tax, taxOwed: 0, latePenalty: 0, lastFilingDay: day, auditRisk: 0 },
  };
}

/** 周期检查：到申报期未缴则累积稽查风险；达阈值触发稽查事件 */
export function checkAudit(state: GameState, day: number): { state: GameState; triggerAudit: boolean } {
  const rule = getTaxRule(state.player.currentRegion);
  const cycle = rule.filingCycleDays;
  if (day - state.tax.lastFilingDay < cycle) return { state, triggerAudit: false };
  if (state.tax.taxOwed <= 0) return { state, triggerAudit: false };

  // 逾期申报：加收滞纳金（欠税 10%；UK 未持 VAT 证则 ×2 惩罚更重），并累积稽查风险
  const penaltyRate = state.player.currentRegion === 'UK' && !state.tax.vatRegistered ? 0.2 : 0.1;
  const penalty = round2(state.tax.taxOwed * penaltyRate);
  const taxOwed = round2(state.tax.taxOwed + penalty);
  const latePenalty = round2((state.tax.latePenalty ?? 0) + penalty);
  const auditRisk = Math.min(1, state.tax.auditRisk + 0.25);
  const triggerAudit = auditRisk >= 0.5;
  return {
    state: {
      ...state,
      tax: { ...state.tax, taxOwed, latePenalty, auditRisk, lastAuditDay: triggerAudit ? day : state.tax.lastAuditDay },
    },
    triggerAudit,
  };
}

/** UK 玩家未持 VAT 证件时，稽查概率 ×3（与 L1 VAT 解锁描述联动） */
export function auditProbabilityMultiplier(state: Pick<GameState, 'player' | 'tax'>): number {
  if (state.player.currentRegion !== 'UK') return 1;
  return state.tax.vatRegistered ? 1 : 3;
}

/** 每日：检查稽查风险（税额本身在回款时已入负债，不在此重复计提） */
export const taxProcessor: DayProcessor = (ctx) => {
  const { state, triggerAudit } = checkAudit(ctx.state, ctx.day);
  return { ...ctx, state, auditTriggered: ctx.auditTriggered || triggerAudit };
};
