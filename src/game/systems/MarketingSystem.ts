// ============================================================
// 营销系统：投流广告 / SEO / 社媒 / 平台大促（大促走事件链）
// 广告与社媒在活动期内额外带来订单；SEO 为月度订阅（持续流量加成）。
// 记账：投放与续费都经 addCash 记入营销支出。
// ============================================================
import type { GameState, MarketingCampaign, CampaignType, Order } from '../types';
import { getProduct } from '../data/products';
import { getTaxRule } from '../data/taxRules';
import { getRegionConfig } from '../data/regions';
import { addCash, round2 } from '../engine/cash';
import { availableQty } from './InventorySystem';
import type { DayProcessor } from '../engine/DayProcessor';

export const DURATION: Record<CampaignType, number> = {
  ads: 3,
  social: 5,
  seo: 999,
  platformEvent: 0,
};

export const MIN_SPEND: Record<CampaignType, number> = {
  ads: 100,
  social: 50,
  seo: 200,
  platformEvent: 0,
};

let campaignSeq = 0;
let mktOrderSeq = 0;

export function startCampaign(
  state: GameState,
  type: CampaignType,
  spend: number,
  day: number,
): { state: GameState; error?: string } {
  if (type === 'platformEvent') return { state, error: '平台大促由活动事件触发' };
  if (spend < MIN_SPEND[type]) return { state, error: `投入至少 $${MIN_SPEND[type]}` };
  if (state.player.gold < spend) return { state, error: '资金不足' };

  const campaign: MarketingCampaign = {
    id: `cmp-${day}-${campaignSeq++}`,
    type,
    spend,
    startedDay: day,
    durationDays: DURATION[type],
    monthly: type === 'seo',
  };
  return {
    state: addCash(
      { ...state, campaigns: [...state.campaigns, campaign] },
      -spend,
      'marketing',
      { day, label: type },
    ),
  };
}

function makeCampaignOrder(state: GameState, day: number, campaign: MarketingCampaign): Order | null {
  // 营销订单同样只能卖"可售余量"，避免超卖（ADR-1）
  const inv = state.inventory.find(
    (it) => (it.isListed ?? false) && availableQty(state, it.productId, it.warehouseType) > 0,
  );
  if (!inv) return null;
  const product = getProduct(inv.productId);
  const price = product ? product.basePrice : 10;
  const sellable = availableQty(state, inv.productId, inv.warehouseType);
  
  // 订单数量与投放金额挂钩：基础 1 单 + 每 $100 投放增加 1 单
  const baseOrders = 1;
  const bonusOrders = Math.floor(campaign.spend / 100);
  const totalOrders = baseOrders + bonusOrders;
  const qty = Math.min(totalOrders, sellable);
  
  if (qty <= 0) return null;
  const region = getRegionConfig(state.player.currentRegion);
  const totalAmount = round2(price * qty);
  mktOrderSeq++;
  return {
    orderId: `MK-${day}-${mktOrderSeq}`,
    productId: inv.productId,
    productName: product?.name ?? inv.productId,
    quantity: qty,
    unitPrice: price,
    totalAmount,
    taxAmount: round2(totalAmount * getTaxRule(region.id).rate),
    shippingCost: 0,
    platformFeeRate: region.platformFeeRate,
    status: 'pending',
    shippingType: inv.warehouseType,
    region: state.player.currentRegion,
    createdAt: day,
    deadline: day + 2,
    isCOD: false,
    expectedPaymentDay: day + region.paymentCycle + region.logisticsSpeed,
  };
}

export const marketingProcessor: DayProcessor = (ctx) => {
  let state = ctx.state;
  let orders = state.orders;

  for (const cmp of state.campaigns) {
    const active = ctx.day - cmp.startedDay < cmp.durationDays;
    if (!active) continue;
    if (cmp.type === 'ads') {
      const o = makeCampaignOrder(state, ctx.day, cmp);
      if (o) orders = [...orders, o];
    } else if (cmp.type === 'social' && ctx.day % 2 === 0) {
      const o = makeCampaignOrder(state, ctx.day, cmp);
      if (o) orders = [...orders, o];
    }
  }

  // 月度订阅扣费（仅 SEO 这类 monthly 活动）
  if (ctx.day % 30 === 0) {
    for (const cmp of state.campaigns) {
      if (!cmp.monthly) continue;
      state = addCash(state, -cmp.spend, 'marketing', { day: ctx.day, label: `续费：${cmp.type}` });
    }
  }

  // 过期活动清理
  const campaigns = state.campaigns.filter((c) => c.monthly || ctx.day - c.startedDay < c.durationDays);

  if (orders === state.orders && campaigns === state.campaigns) {
    return { ...ctx, state };
  }

  return {
    ...ctx,
    state: { ...state, orders, campaigns },
  };
};
