// ============================================================
// 剧情选择必须真的影响经营：规则乘数、合伙人分成、补贴、出售溢价
// ============================================================
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createTestState } from '../testFixtures';
import { purchaseDiscount } from './SourcingSystem';
import { shippingMultiplier } from './CarriersSystem';
import { applyInvestorShare, applySaleProceeds } from './FinanceSystem';
import { runDay } from '../engine/DayProcessor';
import { addCash, ledgerForDay } from '../engine/cash';
import type { ActiveRule, GameState } from '../types';

function withRule(kind: ActiveRule['kind'], extra: Record<string, unknown>): GameState {
  const base = createTestState({ player: { ...createTestState().player, day: 10 } });
  return {
    ...base,
    activeRules: [{ kind, days: 999, untilDay: 40, ...extra } as ActiveRule],
  };
}

describe('剧情选择对经营的真实影响', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('sourcing 成本规则会改变采购倍率（独家 −8% / 转单 +20%）', () => {
    const base = createTestState();
    expect(purchaseDiscount(base)).toBe(1);
    expect(purchaseDiscount(withRule('cost_mult', { key: 'sourcing', mult: 0.92 }))).toBeCloseTo(0.92, 5);
    expect(purchaseDiscount(withRule('cost_mult', { key: 'sourcing', mult: 1.2 }))).toBeCloseTo(1.2, 5);
  });

  it('shipping 成本规则会改变运费倍率', () => {
    const base = shippingMultiplier({ carrierId: 'rabbit' }, 10);
    const ruled = shippingMultiplier(
      {
        carrierId: 'rabbit',
        activeRules: [{ kind: 'cost_mult', key: 'shipping', mult: 0.8, days: 30, untilDay: 40 }],
        player: { ...createTestState().player, day: 10 },
      },
      10,
    );
    expect(ruled).toBeCloseTo(base * 0.8, 5);
  });

  it('学生拉同学入伙后，每笔正利润自动分出 10%', () => {
    const base = createTestState({ pact: { kind: 'partner', share: 0.1, sinceDay: 1, note: '合伙' } });
    const state = addCash(base, 1000, 'orderRevenue', { day: 5, label: '回款' });
    const after = applyInvestorShare(state, 5);
    const shareEntry = after.cashLedger.find((entry) => entry.kind === 'investorShare');
    expect(shareEntry?.amount).toBeCloseTo(-100, 2);
    expect(shareEntry?.label).toBe('合伙人利润分成');
  });

  it('申请补贴：D30 判定一次，通过得 $2,000，未通过没有进账，且不会重复判定', () => {
    const state = createTestState({ storyFlags: { pending_grant: true } });

    vi.spyOn(Math, 'random').mockReturnValue(0.1);
    const approved = runDay(state, 30).state;
    expect(approved.storyFlags.grant_resolved).toBe(true);
    expect(ledgerForDay(approved, 30).some((e) => e.kind === 'otherRevenue' && e.amount === 2000)).toBe(true);

    vi.spyOn(Math, 'random').mockReturnValue(0.9);
    const rejected = runDay(state, 30).state;
    expect(rejected.storyFlags.grant_resolved).toBe(true);
    expect(ledgerForDay(rejected, 30).some((e) => e.kind === 'otherRevenue')).toBe(false);

    // 已结算的存档不会再次判定
    const again = runDay(approved, 31).state;
    expect(ledgerForDay(again, 31).some((e) => e.kind === 'otherRevenue')).toBe(false);
  });

  it('出售店铺溢价 20% 只入账一次', () => {
    const base = createTestState({
      player: { ...createTestState().player, gold: 1000, day: 10 },
      storyFlags: { sold_business: true },
    });
    const sold = applySaleProceeds(base);
    expect(sold.player.gold).toBeCloseTo(1200, 2);
    expect(sold.storyFlags.sale_premium_paid).toBe(true);
    expect(applySaleProceeds(sold).player.gold).toBeCloseTo(1200, 2);
  });
});
