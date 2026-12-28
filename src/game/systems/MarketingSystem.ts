// ============================================================
// 营销系统：投流广告 / SEO / 社媒 / 平台大促（大促走事件链）
// 广告与社媒在活动期内额外带来订单；SEO 为月度订阅（持续流量加成）。
// 记账：投放与续费都经 addCash 记入营销支出。
// ============================================================
import type { GameState, MarketingCampaign, CampaignType, Order } from '../types';
import { getProduct } from '../data/products';
import { getTaxRule } from '../data/taxRules';
import { getRegionConfig } from '../data/regions';
import { calculateExpectedPaymentDay } from '../engine/formulas';
import { addCash, round2 } from '../engine/cash';
import { isRuleActive } from '../engine/StoryDirector';
import { buildAvailableStock, reserveStock } from './InventorySystem';
import { isShopOpen } from './OpeningSystem';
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

export interface CampaignEstimation {
  estimatedOrders: number;
  estimatedUnits: number;
  estimatedRevenue: number;
  roi: number;
}

/** 预估营销活动的效果：与 marketingProcessor 共用"可售库存 SKU 依次占用"的同一口径。
 *  注意：预估从当前时刻起算单活动，不扣除同日其他活动/自然流量的占用（并发时实际会低于预估）。 */
export function getCampaignEstimation(
  state: Pick<GameState, 'inventory' | 'orders'>,
  type: CampaignType,
  spend: number,
  shopOpen = true,
): CampaignEstimation {
  if (type === 'seo' || !shopOpen) {
    return { estimatedOrders: 0, estimatedUnits: 0, estimatedRevenue: 0, roi: 0 };
  }

  const duration = DURATION[type];
  const perOrder = 1 + Math.floor(spend / 100);
  const stock = buildAvailableStock(state);
  let estimatedOrders = 0;
  let estimatedUnits = 0;
  let estimatedRevenue = 0;

  for (let offset = 1; offset <= duration; offset++) {
    const active = type === 'ads' || (type === 'social' && (offset - 1) % 2 === 0);
    if (!active) continue;
    const candidate = state.inventory.find(
      (it) => (it.isListed ?? false)
        && (stock.get(`${it.productId}:${it.warehouseType}`) ?? 0) > 0,
    );
    if (!candidate) break;
    const qty = reserveStock(stock, candidate.productId, candidate.warehouseType, perOrder);
    if (qty <= 0) continue;
    const product = getProduct(candidate.productId);
    const price = candidate.sellingPrice ?? product?.basePrice ?? 10;
    estimatedOrders += 1;
    estimatedUnits += qty;
    estimatedRevenue = round2(estimatedRevenue + price * qty);
  }
  const roi = spend > 0 ? (estimatedRevenue - spend) / spend : 0;

  return {
    estimatedOrders,
    estimatedUnits,
    estimatedRevenue,
    roi: Math.round(roi * 100) / 100,
  };
}

/** 中途停止活动（广告/社媒/SEO 订阅均可）：已投费用不退，仅从下一日结起不再产生订单/扣费 */
export function cancelCampaign(state: GameState, campaignId: string): { state: GameState; error?: string } {
  const campaign = state.campaigns.find((c) => c.id === campaignId);
  if (!campaign) return { state, error: '活动不存在' };
  if (campaign.endedDay !== undefined) return { state, error: '活动已结束' };
  return {
    state: { ...state, campaigns: state.campaigns.filter((c) => c.id !== campaignId) },
  };
}

let campaignSeq = 0;
let mktOrderSeq = 0;

export function startCampaign(
  state: GameState,
  type: CampaignType,
  spend: number,
  day: number,
): { state: GameState; error?: string } {
  if (type === 'platformEvent') return { state, error: '平台大促由活动事件触发' };
  if (isRuleActive(state, 'action_lock', 'marketing', day)) {
    return { state, error: '营销活动被剧情锁定，暂时无法启动' };
  }
  if (!isShopOpen(state)) {
    return { state, error: '店铺尚未开业（开业证件未办齐），投流不会带来订单' };
  }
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

function makeCampaignOrder(
  state: GameState,
  day: number,
  campaign: MarketingCampaign,
  availableStock: Map<string, number>,
): Order | null {
  const inv = state.inventory.find(
    (it) => (it.isListed ?? false)
      && (availableStock.get(`${it.productId}:${it.warehouseType}`) ?? 0) > 0,
  );
  if (!inv) return null;
  const product = getProduct(inv.productId);
  // 与自然订单同口径：优先使用商品当前上架售价（含新手建议价）；旧存档缺失时才退回基准价
  const price = inv.sellingPrice ?? product?.basePrice ?? 10;

  // 订单数量与投放金额挂钩：基础 1 单 + 每 $100 投放增加 1 单
  const baseOrders = 1;
  const bonusOrders = Math.floor(campaign.spend / 100);
  const totalOrders = baseOrders + bonusOrders;
  const qty = reserveStock(availableStock, inv.productId, inv.warehouseType, totalOrders);
  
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
    expectedPaymentDay: calculateExpectedPaymentDay(state, day),
  };
}

export const marketingProcessor: DayProcessor = (ctx) => {
  let state = ctx.state;
  const generatedOrders: Order[] = [];
  const results = new Map<string, { orders: number; units: number; revenue: number }>();
  const availableStock = buildAvailableStock(state, ctx.newOrders);

  for (const cmp of state.campaigns) {
    const active = ctx.day > cmp.startedDay && ctx.day <= cmp.startedDay + cmp.durationDays;
    if (!active) continue;
    // 与自然流量同口径：未办齐开业证件（店铺未开业）时投放不产生订单；订阅扣费不受影响
    if (!isShopOpen(state)) continue;
    const shouldGenerate = cmp.type === 'ads'
      || (cmp.type === 'social' && (ctx.day - cmp.startedDay - 1) % 2 === 0);
    if (!shouldGenerate) continue;

    const order = makeCampaignOrder(state, ctx.day, cmp, availableStock);
    if (!order) continue;
    generatedOrders.push(order);
    const result = results.get(cmp.id) ?? { orders: 0, units: 0, revenue: 0 };
    result.orders += 1;
    result.units += order.quantity;
    result.revenue = round2(result.revenue + order.totalAmount);
    results.set(cmp.id, result);
  }

  // 月度订阅扣费（仅 SEO 这类 monthly 活动）
  if (ctx.day % 30 === 0) {
    for (const cmp of state.campaigns) {
      if (!cmp.monthly) continue;
      state = addCash(state, -cmp.spend, 'marketing', { day: ctx.day, label: `续费：${cmp.type}` });
    }
  }

  const trackedCampaigns = state.campaigns.map((campaign) => {
    const result = results.get(campaign.id);
    const ended = !campaign.monthly && ctx.day > campaign.startedDay + campaign.durationDays;
    return {
      ...campaign,
      generatedOrders: (campaign.generatedOrders ?? 0) + (result?.orders ?? 0),
      generatedUnits: (campaign.generatedUnits ?? 0) + (result?.units ?? 0),
      generatedRevenue: round2((campaign.generatedRevenue ?? 0) + (result?.revenue ?? 0)),
      endedDay: ended ? campaign.startedDay + campaign.durationDays : campaign.endedDay,
    };
  });
  const ongoing = trackedCampaigns.filter((campaign) => campaign.monthly || campaign.endedDay === undefined);
  const completed = trackedCampaigns
    .filter((campaign) => campaign.endedDay !== undefined)
    .sort((a, b) => (a.endedDay ?? 0) - (b.endedDay ?? 0))
    .slice(-5);
  const campaigns = [...ongoing, ...completed];

  return {
    ...ctx,
    state: { ...state, campaigns },
    newOrders: [...ctx.newOrders, ...generatedOrders],
  };
};
