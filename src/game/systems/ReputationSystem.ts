// ============================================================
// 评价与复购系统：已签收订单产生评价，影响声誉；满意客户概率复购
// ============================================================
import type { GameState, Order, Review } from '../types';
import { getProduct } from '../data/products';
import { getTaxRule } from '../data/taxRules';
import { getRegionConfig } from '../data/regions';
import { round2 } from '../engine/cash';
import { availableQty } from './InventorySystem';
import { getReplyConversionBoost } from './CustomerInteractionSystem';
import type { DayProcessor } from '../engine/DayProcessor';

let reviewSeq = 0;
let reorderSeq = 0;

function makeReview(order: Order, day: number): Review {
  const product = getProduct(order.productId);
  const risk = product?.riskLevel ?? 'genuine';
  // 风险等级越高、超时越久，差评概率越大
  const onTime = day <= order.expectedPaymentDay + 3;
  const badBias = (risk === 'counterfeit' ? 0.4 : risk === 'whiteLabel' ? 0.2 : 0.05) + (onTime ? 0 : 0.2);

  const roll = pseudoRandom(day + order.orderId.length + reviewSeq);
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
  reviewSeq++;
  return { id: `rev-${day}-${reviewSeq}`, orderId: order.orderId, sentiment, day, comment };
}

// 简易确定性随机（避免依赖 Math.random，便于测试）
function pseudoRandom(seed: number): number {
  const x = Math.sin(seed * 999.13) * 10000;
  return x - Math.floor(x);
}

export function reputationProcessorFn(state: GameState, day: number): GameState {
  const reviewedIds = new Set(state.reviews.map((r) => r.orderId));
  const newReviews: Review[] = [];
  let reputationDelta = 0;

  for (const o of state.orders) {
    if (o.status === 'delivered' && o.paid && !reviewedIds.has(o.orderId)) {
      const review = makeReview(o, day);
      newReviews.push(review);
      reputationDelta += review.sentiment === 'positive' ? 2 : review.sentiment === 'negative' ? -3 : 0;
    }
  }

  if (newReviews.length === 0 && reputationDelta === 0) return state;

  // 复购：每条好评有概率带来一张新订单（仅从可售库存里产生，避免超卖）
  // 回复评价可以提升复购率
  let orders = state.orders;
  const positiveCount = newReviews.filter((r) => r.sentiment === 'positive').length;
  const replyBoost = getReplyConversionBoost(state);
  const reorderProbability = 0.3 * (1 + replyBoost); // 基础30% + 回复加成

  for (let i = 0; i < positiveCount; i++) {
    if (pseudoRandom(day + i + reorderSeq) < reorderProbability) {
      const inv = state.inventory.find(
        (it) => (it.isListed ?? false) && availableQty(state, it.productId, it.warehouseType) > 0,
      );
      if (inv) {
        reorderSeq++;
        orders = [...orders, minimalOrder(inv.productId, Math.min(2, inv.quantity), day, reorderSeq, state)];
      }
    }
  }

  return {
    ...state,
    reviews: [...state.reviews, ...newReviews],
    orders,
    player: {
      ...state.player,
      reputation: Math.max(0, Math.min(100, state.player.reputation + reputationDelta)),
    },
  };
}

function minimalOrder(productId: string, qty: number, day: number, seq: number, state: GameState): Order {
  const product = getProduct(productId);
  const price = product ? product.basePrice : 10;
  const total = round2(price * qty);
  const region = getRegionConfig(state.player.currentRegion);
  return {
    orderId: `RO-${day}-${seq}`,
    productId,
    productName: product?.name ?? productId,
    quantity: qty,
    unitPrice: price,
    totalAmount: total,
    taxAmount: round2(total * getTaxRule(region.id).rate),
    shippingCost: 0,
    platformFeeRate: region.platformFeeRate,
    status: 'pending',
    shippingType: region.requiresOverseasWarehouse ? 'overseas' : 'self',
    region: state.player.currentRegion,
    createdAt: day,
    deadline: day + 2,
    isCOD: false,
    expectedPaymentDay: day + region.paymentCycle + region.logisticsSpeed,
  };
}

export const reputationProcessor: DayProcessor = (ctx) => ({
  ...ctx,
  state: reputationProcessorFn(ctx.state, ctx.day),
});
