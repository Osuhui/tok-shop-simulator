// ============================================================
// 关系系统：信任不只来自剧情选项，也来自日常经营行为
// ------------------------------------------------------------
// - 供应商：持续出单（每 25 单已回款订单 +1）
// - 平台：按时履约（每 20 单已回款订单 +1；当天有超时取消 −1）
// - 买家：好评每 20 条 +1，差评每 5 条 −2
// - 家人朋友：连续照顾好健康（健康分 ≥4 每 4 天 +1）
// 进度用 relationProgress 记里程碑，避免重复加分；信任首次 >30 时提示解锁的剧情。
// 只改 relations / relationProgress / storyFlags / notifications，不直接动现金与库存。
// ============================================================
import type { DayProcessor } from '../engine/DayProcessor';
import type { GameState, RelationId } from '../types';
import { appendNotification } from './NotificationSystem';

export const RELATION_BEHAVIOR = {
  supplierEveryPaid: 25,
  platformEveryPaid: 20,
  buyersEveryPositive: 20,
  buyersEveryNegative: 5,
  buyersNegativePenalty: 2,
  innerHealthyDays: 4,
  innerHealthyThreshold: 4,
  highTrustThreshold: 30,
} as const;

const RELATION_NAMES: Record<RelationId, string> = {
  supplier: '供应商',
  platform: '平台',
  buyers: '买家',
  rivals: '同行',
  inner: '家人朋友',
};

const UNLOCK_HINTS: Record<RelationId, string> = {
  supplier: '「独家合作」等供应商剧情会向你开放。',
  platform: '「新规内测」等平台资源剧情会向你开放。',
  buyers: '「老客团购」等买家口碑剧情会向你开放。',
  rivals: '同行剧情会按高信任分支展开。',
  inner: '「内在支持」等家人朋友剧情会向你开放。',
};

function bumpTrust(state: GameState, target: RelationId, delta: number): GameState {
  if (delta === 0) return state;
  const current = state.relations[target] ?? { trust: 0, tags: [] };
  const trust = Math.max(-100, Math.min(100, current.trust + delta));
  if (trust === current.trust) return state;
  return {
    ...state,
    relations: {
      ...state.relations,
      [target]: { ...current, trust },
    },
  };
}

/**
 * 纯函数：当日经营行为结算关系信任。
 * 输入当天结束后的 state（reviews 已含当天新增），返回更新后的 state。
 */
export function applyRelationshipBehavior(state: GameState, day: number, overdueCount: number): GameState {
  let next = state;
  const progress = { ...(next.relationProgress ?? {}) };
  let progressChanged = false;

  const paid = next.orders.filter((order) => order.paid).length;

  // 供应商：持续回款 = 持续进货
  const lastSupplierPaid = progress.supplier_paid ?? paid;
  if (paid - lastSupplierPaid >= RELATION_BEHAVIOR.supplierEveryPaid) {
    const gained = Math.floor((paid - lastSupplierPaid) / RELATION_BEHAVIOR.supplierEveryPaid);
    next = bumpTrust(next, 'supplier', gained);
    progress.supplier_paid = lastSupplierPaid + gained * RELATION_BEHAVIOR.supplierEveryPaid;
    progressChanged = true;
  } else if (progress.supplier_paid === undefined) {
    progress.supplier_paid = paid;
    progressChanged = true;
  }

  // 平台：按时履约加分，当天超时取消扣分
  const lastPlatformPaid = progress.platform_paid ?? paid;
  if (paid - lastPlatformPaid >= RELATION_BEHAVIOR.platformEveryPaid) {
    const gained = Math.floor((paid - lastPlatformPaid) / RELATION_BEHAVIOR.platformEveryPaid);
    next = bumpTrust(next, 'platform', gained);
    progress.platform_paid = lastPlatformPaid + gained * RELATION_BEHAVIOR.platformEveryPaid;
    progressChanged = true;
  } else if (progress.platform_paid === undefined) {
    progress.platform_paid = paid;
    progressChanged = true;
  }
  if (overdueCount > 0) {
    next = bumpTrust(next, 'platform', -1);
  }

  // 买家：好评累积、差评惩罚
  const positive = next.reviews.filter((review) => review.sentiment === 'positive').length;
  const negative = next.reviews.filter((review) => review.sentiment === 'negative').length;

  const lastPositive = progress.buyers_positive ?? positive;
  if (positive - lastPositive >= RELATION_BEHAVIOR.buyersEveryPositive) {
    const gained = Math.floor((positive - lastPositive) / RELATION_BEHAVIOR.buyersEveryPositive);
    next = bumpTrust(next, 'buyers', gained);
    progress.buyers_positive = lastPositive + gained * RELATION_BEHAVIOR.buyersEveryPositive;
    progressChanged = true;
  } else if (progress.buyers_positive === undefined) {
    progress.buyers_positive = positive;
    progressChanged = true;
  }

  const lastNegative = progress.buyers_negative ?? negative;
  if (negative - lastNegative >= RELATION_BEHAVIOR.buyersEveryNegative) {
    const groups = Math.floor((negative - lastNegative) / RELATION_BEHAVIOR.buyersEveryNegative);
    next = bumpTrust(next, 'buyers', -groups * RELATION_BEHAVIOR.buyersNegativePenalty);
    progress.buyers_negative = lastNegative + groups * RELATION_BEHAVIOR.buyersEveryNegative;
    progressChanged = true;
  } else if (progress.buyers_negative === undefined) {
    progress.buyers_negative = negative;
    progressChanged = true;
  }

  // 家人朋友：健康分 ≥4 的日子计入连续健康天数
  if (next.player.healthScore >= RELATION_BEHAVIOR.innerHealthyThreshold) {
    const days = (progress.inner_healthy_days ?? 0) + 1;
    if (days >= RELATION_BEHAVIOR.innerHealthyDays) {
      next = bumpTrust(next, 'inner', 1);
      progress.inner_healthy_days = 0;
    } else {
      progress.inner_healthy_days = days;
    }
    progressChanged = true;
  }

  if (progressChanged) {
    next = { ...next, relationProgress: progress };
  }

  // 信任首次越过 30：提示对应剧情已解锁（每个关系每局只提示一次）
  for (const target of Object.keys(next.relations) as RelationId[]) {
    const trust = next.relations[target]?.trust ?? 0;
    if (trust <= RELATION_BEHAVIOR.highTrustThreshold) continue;
    const flag = `relation_high_${target}`;
    if (next.storyFlags?.[flag]) continue;
    next = {
      ...next,
      storyFlags: { ...next.storyFlags, [flag]: true },
      notifications: appendNotification(next.notifications, {
        id: `relation-high-${target}-${day}`,
        title: `🤝 ${RELATION_NAMES[target]}信任升温`,
        message: `经营行为让${RELATION_NAMES[target]}信任达到 ${trust}（>30）：${UNLOCK_HINTS[target]}`,
        type: 'info',
        timestamp: Date.now(),
        day,
        read: false,
      }),
    };
  }

  return next;
}

export const relationshipProcessor: DayProcessor = (ctx, day) => {
  const state = applyRelationshipBehavior(ctx.state, day, ctx.overdueCount);
  return state === ctx.state ? ctx : { ...ctx, state };
};
