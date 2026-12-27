// ============================================================
// 评价与复购系统：已签收订单产生评价，影响声誉；满意客户概率复购
// ============================================================
import type { GameState, Order, Review, WarehouseType } from '../types';
import { getProduct } from '../data/products';
import { getTaxRule } from '../data/taxRules';
import { getRegionConfig } from '../data/regions';
import { calculateExpectedPaymentDay } from '../engine/formulas';
import { round2 } from '../engine/cash';
import { buildAvailableStock, reserveStock } from './InventorySystem';
import { getReplyConversionBoost } from './CustomerInteractionSystem';
import type { DayProcessor } from '../engine/DayProcessor';

/**
 * 评价/复购的掷骰只能依赖局面本身（天数 + 订单在队列中的位置 + 已有评价数），
 * 不能掺入模块级计数器或订单号。
 * 旧实现用 `reviewSeq`/`reorderSeq`（模块级、从不重置）和 `orderId.length` 做骰面种子：
 * 前者让"新开一局"继承上一局在内存里累计的计数，后者让投放/达人订单的流水号长度
 * （随 MarketingSystem 的模块计数器增长）改变同一张订单的评价结果。
 * 两者都会让同一存档同一天掷出不同的好评/复购，模拟测试也因此随用例执行顺序抖动。
 */
function makeReview(order: Order, day: number, seq: number, orderIndex: number): Review {
  const product = getProduct(order.productId);
  const risk = product?.riskLevel ?? 'genuine';
  // 风险等级越高、超时越久，差评概率越大
  const onTime = day <= order.expectedPaymentDay + 3;
  const badBias = (risk === 'counterfeit' ? 0.4 : risk === 'whiteLabel' ? 0.2 : 0.05) + (onTime ? 0 : 0.2);

  const roll = pseudoRandom(day * 131 + orderIndex);
  let sentiment: Review['sentiment'];
  let comment: string;
  if (roll < badBias) {
    sentiment = 'negative';
    comment = '质量与描述不符，差评！';
  } else if (roll < badBias + 0.2) {
    sentiment = 'neutral';
    comment = '中规中矩。';
  } else {
    sentiment = 'positive';
    comment = '很喜欢，物流也快！';
  }
  return { id: `rev-${day}-${seq}`, orderId: order.orderId, sentiment, day, comment };
}

// 简易确定性随机（避免依赖 Math.random，便于测试）
function pseudoRandom(seed: number): number {
  const x = Math.sin(seed * 999.13) * 10000;
  return x - Math.floor(x);
}

/** 复购订单号前缀：序号由局面推导，见 makeReview 上方说明 */
const REORDER_PREFIX = 'RO-';

export function reputationProcessorFn(
  state: GameState,
  day: number,
  reservedOrders: Order[] = [],
): GameState {
  const reviewedIds = new Set(state.reviews.map((r) => r.orderId));
  const newReviews: Review[] = [];
  let reputationDelta = 0;
  let reviewSeq = state.reviews.length;

  for (const [orderIndex, o] of state.orders.entries()) {
    if (o.status === 'delivered' && o.paid && !reviewedIds.has(o.orderId)) {
      const review = makeReview(o, day, reviewSeq, orderIndex);
      reviewSeq++;
      newReviews.push(review);
      reputationDelta += review.sentiment === 'positive' ? 2 : review.sentiment === 'negative' ? -3 : 0;
    }
  }

  const newNegativeCount = newReviews.filter((r) => r.sentiment === 'negative').length;
  // 声誉回暖通道：当天没有新差评且口碑低于 50 时，每天 +1（给差评/事件打残后的口碑一个回升路径）
  const recovery =
    newNegativeCount === 0 && state.player.reputation < REPUTATION_RECOVERY_CAP
      ? REPUTATION_RECOVERY_PER_DAY
      : 0;

  if (newReviews.length === 0 && reputationDelta === 0 && recovery === 0) return state;

  // 复购：每条好评有概率带来一张新订单（仅从可售库存里产生，避免超卖）
  // 回复评价可以提升复购率
  let orders = state.orders;
  const availableStock = buildAvailableStock(state, reservedOrders);
  let reorderSeq = orders.reduce((n, o) => (o.orderId.startsWith(REORDER_PREFIX) ? n + 1 : n), 0);
  const positiveCount = newReviews.filter((r) => r.sentiment === 'positive').length;
  const replyBoost = getReplyConversionBoost(state);
  const reorderProbability = 0.3 * (1 + replyBoost); // 基础30% + 回复加成

  for (let i = 0; i < positiveCount; i++) {
    if (pseudoRandom(day + i + reorderSeq) < reorderProbability) {
      const inv = state.inventory.find(
        (it) => (it.isListed ?? false)
          && (availableStock.get(`${it.productId}:${it.warehouseType}`) ?? 0) > 0,
      );
      if (inv) {
        const qty = reserveStock(availableStock, inv.productId, inv.warehouseType, Math.min(2, inv.quantity));
        if (qty > 0) {
          orders = [...orders, minimalOrder(inv.productId, qty, inv.warehouseType, day, ++reorderSeq, state)];
        }
      }
    }
  }

  return {
    ...state,
    reviews: [...state.reviews, ...newReviews],
    orders,
    player: {
      ...state.player,
      reputation: Math.max(0, Math.min(100, state.player.reputation + reputationDelta + recovery)),
    },
  };
}

function minimalOrder(
  productId: string,
  qty: number,
  warehouseType: WarehouseType,
  day: number,
  seq: number,
  state: GameState,
): Order {
  const product = getProduct(productId);
  const price = product ? product.basePrice : 10;
  const total = round2(price * qty);
  const region = getRegionConfig(state.player.currentRegion);
  return {
    orderId: `${REORDER_PREFIX}${day}-${seq}`,
    productId,
    productName: product?.name ?? productId,
    quantity: qty,
    unitPrice: price,
    totalAmount: total,
    taxAmount: round2(total * getTaxRule(region.id).rate),
    shippingCost: 0,
    platformFeeRate: region.platformFeeRate,
    status: 'pending',
    shippingType: warehouseType,
    region: state.player.currentRegion,
    createdAt: day,
    deadline: day + 2,
    isCOD: false,
    expectedPaymentDay: calculateExpectedPaymentDay(state, day),
  };
}

/** 声誉回暖：无新差评的日子每天 +1，直到回到 50 */
export const REPUTATION_RECOVERY_CAP = 50;
export const REPUTATION_RECOVERY_PER_DAY = 1;

export const reputationProcessor: DayProcessor = (ctx) => ({
  ...ctx,
  state: reputationProcessorFn(ctx.state, ctx.day, ctx.newOrders),
});
