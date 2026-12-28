// ============================================================
// 关系系统：经营行为累计信任（好评/履约/持续出单/健康）
// ============================================================
import { describe, expect, it } from 'vitest';
import { createTestState, makeTestOrder } from '../testFixtures';
import { applyRelationshipBehavior, RELATION_BEHAVIOR } from './RelationshipSystem';
import { inner_support } from '../data/storyNodes';
import type { GameState, Review } from '../types';

function withPaidOrders(count: number): GameState {
  const base = createTestState();
  return {
    ...base,
    relationProgress: {},
    orders: Array.from({ length: count }, (_, index) =>
      makeTestOrder({ orderId: `P-${index}`, paid: true }),
    ),
  };
}

function review(sentiment: Review['sentiment'], index: number): Review {
  return { id: `R-${index}`, orderId: `O-${index}`, sentiment, day: 3, comment: 'x' };
}

describe('经营行为累计关系信任', () => {
  it('持续回款出单会缓慢提升供应商与平台信任，里程碑不重复计分', () => {
    const start = createTestState({ relationProgress: {} });
    const first = applyRelationshipBehavior(start, 2, 0); // 基线：paid=0
    expect(first.relations.supplier.trust).toBe(0);

    const withSupplierMilestone = withPaidOrders(RELATION_BEHAVIOR.supplierEveryPaid);
    withSupplierMilestone.relationProgress = { ...first.relationProgress };
    const next = applyRelationshipBehavior(withSupplierMilestone, 3, 0);
    expect(next.relations.supplier.trust).toBe(1);
    // 同一批订单再结算不会重复加信任
    const again = applyRelationshipBehavior({ ...next, orders: withSupplierMilestone.orders }, 4, 0);
    expect(again.relations.supplier.trust).toBe(1);
  });

  it('平台信任按 20 单回款累计，当天出现超时取消则扣 1', () => {
    const base = withPaidOrders(RELATION_BEHAVIOR.platformEveryPaid);
    base.relationProgress = {
      supplier_paid: RELATION_BEHAVIOR.supplierEveryPaid,
      platform_paid: 0,
    };
    const okDay = applyRelationshipBehavior(base, 5, 0);
    expect(okDay.relations.platform.trust).toBe(1);

    const overdue = applyRelationshipBehavior({ ...okDay, orders: base.orders }, 6, 2);
    expect(overdue.relations.platform.trust).toBe(0);
  });

  it('买家信任：好评每 20 条 +1，差评每 5 条 −2', () => {
    const base = createTestState({
      relationProgress: { buyers_positive: 0, buyers_negative: 0 },
      reviews: [
        ...Array.from({ length: RELATION_BEHAVIOR.buyersEveryPositive }, (_, i) => review('positive', i)),
        ...Array.from({ length: RELATION_BEHAVIOR.buyersEveryNegative }, (_, i) => review('negative', 100 + i)),
      ],
    });
    const next = applyRelationshipBehavior(base, 8, 0);
    // +1 −2 = −1：差评的权重明显更高
    expect(next.relations.buyers.trust).toBe(-1);
  });

  it('家人朋友信任：健康分 ≥4 连续 4 天 +1；健康差的日子不计', () => {
    let state = createTestState({
      player: { ...createTestState().player, healthScore: 5 },
      relationProgress: {},
    });
    for (let i = 0; i < 3; i++) state = applyRelationshipBehavior(state, 10 + i, 0);
    expect(state.relations.inner.trust).toBe(0);
    state = applyRelationshipBehavior(state, 13, 0);
    expect(state.relations.inner.trust).toBe(1);

    const lowHealth = applyRelationshipBehavior(
      { ...state, player: { ...state.player, healthScore: 2.5 } },
      14,
      0,
    );
    expect(lowHealth.relations.inner.trust).toBe(1);
    expect(lowHealth.relationProgress?.inner_healthy_days).toBe(0);
  });

  it('家人朋友信任可由长期健康经营解锁「内在支持」剧情（过去永远不可达）', () => {
    let state = createTestState({
      player: { ...createTestState().player, healthScore: 5, day: 1 },
      relationProgress: {},
    });
    for (let day = 2; day <= 125; day++) state = applyRelationshipBehavior(state, day, 0);
    expect(state.relations.inner.trust).toBeGreaterThan(30);
    expect(inner_support.triggerWhen(state)).toBe(true);
  });

  it('信任首次超过 30 时提示已解锁剧情，同一关系只提示一次', () => {
    const base = withPaidOrders(RELATION_BEHAVIOR.supplierEveryPaid);
    base.relationProgress = { supplier_paid: 0 };
    base.relations = {
      ...base.relations,
      supplier: { trust: 30, tags: [] },
    };
    const crossed = applyRelationshipBehavior(base, 20, 0);
    expect(crossed.relations.supplier.trust).toBe(31);
    expect(crossed.storyFlags.relation_high_supplier).toBe(true);
    const note = crossed.notifications.find((item) => item.title.includes('供应商信任升温'));
    expect(note?.message).toContain('独家合作');

    const again = applyRelationshipBehavior({ ...crossed, orders: base.orders, relationProgress: {} }, 21, 0);
    expect(again.notifications.filter((item) => item.title.includes('供应商信任升温'))).toHaveLength(1);
  });
});
