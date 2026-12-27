// ============================================================
// 核心计算公式
// ============================================================
import type { Product, Influencer, RegionConfig, RegionId, GameState } from '../types';
import { getRegionConfig } from '../data/regions';
import { round2 } from './cash';

/** 真正的破产阈值：允许短期负现金周转，跌破这条线才结束。 */
export const BANKRUPTCY_THRESHOLD = -500;

// ============================================================
// 回款日期
// ============================================================

/** 首批订单最多等 7 天回款，避免美国市场前 20 天现金空窗；后续订单按区域正常账期。 */
export function calculateExpectedPaymentDay(
  state: Pick<GameState, 'orders' | 'player'>,
  orderDay: number,
): number {
  const region = getRegionConfig(state.player.currentRegion);
  const normalPaymentDay = orderDay + region.paymentCycle + region.logisticsSpeed;
  const isFirstOrderBatch = state.orders.length === 0 && state.player.totalRevenue === 0;
  return isFirstOrderBatch ? Math.min(normalPaymentDay, orderDay + 7) : normalPaymentDay;
}

// ============================================================
// 达人合作成功率
// ============================================================

/**
 * P_success = BaseWill × (1 + (V_player - V_expected) / 20) × MatchScore × (1 - F_risk)
 * @param willingnessBonus 身份加成（如"大学生"更容易被达人接受），直接加到基础意愿上
 */
export function calculateAffiliateSuccessRate(
  influencer: Influencer,
  commissionOffered: number, // 玩家出价佣金比例 (0.0-1.0)
  productTags: string[],
  shopHealthScore: number,
  willingnessBonus = 0,
): number {
  const baseWill = influencer.baseWillingness + willingnessBonus;
  const commissionBonus = 1 + (commissionOffered - influencer.baseCommission) / 0.20;
  const matchScore = calculateMatchScore(productTags, influencer.categoryTags);
  const riskPenalty = shopHealthScore < 3.0 ? 0.3 : 0;

  const probability = baseWill * commissionBonus * matchScore * (1 - riskPenalty);

  // 限制在 0.01 - 0.99 范围内
  return Math.max(0.01, Math.min(0.99, probability));
}

/**
 * 计算商品标签与达人标签的匹配度
 */
export function calculateMatchScore(productTags: string[], influencerTags: string[]): number {
  if (productTags.length === 0 || influencerTags.length === 0) return 0.5;

  const matchedCount = productTags.filter(t => influencerTags.includes(t)).length;
  const ratio = matchedCount / Math.max(productTags.length, influencerTags.length);

  // 映射到 0.3 - 1.5
  return 0.3 + ratio * 1.2;
}

// ============================================================
// 达人带货订单量
// ============================================================

/**
 * OrderQty = BaseOrder × ConversionRate × (1 + (V_player - V_expected) × 2)
 */
export function calculateAffiliateOrderVolume(
  influencer: Influencer,
  commissionOffered: number,
  _region: RegionConfig,
): number {
  const baseOrder = influencer.baseOrderVolume;
  const conversionRate = influencer.recentPerformance * getRegionPriceMatch(influencer.region);
  const commissionMultiplier = 1 + (commissionOffered - influencer.baseCommission) * 2;

  return Math.round(baseOrder * conversionRate * Math.max(0.5, commissionMultiplier));
}

function getRegionPriceMatch(region: RegionId): number {
  switch (region) {
    case 'SEA': return 1.2; // 低客单价易转化
    case 'UK': return 0.9;
    case 'US': return 0.8;  // 高客单价难转化
  }
}

// ============================================================
// 采购成本
// ============================================================

/** 采购成本（discount 为身份折扣，如"电商老手"0.9） */
export function calculatePurchaseCost(product: Product, quantity: number, discount = 1): number {
  let unitCost = product.cost * discount;
  if (quantity >= 500) unitCost *= 0.8;
  else if (quantity >= 100) unitCost *= 0.9;
  return Math.round(unitCost * quantity * 100) / 100;
}

// ============================================================
// 建议售价
// ============================================================

export function calculateSellPrice(
  product: Product,
  regionId: RegionId,
  healthScore: number,
): number {
  const region = getRegionConfig(regionId);
  let price = Math.max(product.basePrice, region.customerPriceRange[0]);
  price = Math.min(price, region.customerPriceRange[1]);
  if (healthScore >= 4.5) price *= 1.1;
  return Math.round(price * 100) / 100;
}

/** 市场参考价：健康店铺的默认定价，作为价格弹性的中性点。 */
export function marketReferencePrice(product: Product, regionId: RegionId): number {
  return calculateSellPrice(product, regionId, 5);
}

/** 自然需求对价格的温和反应；默认价 = 1，极端价格仍有上下限。 */
export function calculatePriceDemandMultiplier(
  product: Product,
  regionId: RegionId,
  sellingPrice: number,
): number {
  const reference = marketReferencePrice(product, regionId);
  if (!Number.isFinite(sellingPrice) || sellingPrice <= 0 || reference <= 0) return 0;
  return round2(Math.max(0.25, Math.min(1.6, Math.pow(sellingPrice / reference, -1.2))));
}

/** 客服调整后的实际退款率，与每日结算共用。 */
export function calculateRefundRate(region: RegionConfig, customerServiceCount: number): number {
  return region.returnRate * Math.max(0.8, Math.min(1, 1 - 0.03 * Math.max(0, customerServiceCount)));
}

export function getSellingPriceRange(
  product: Product,
  regionId: RegionId,
): { min: number; max: number } {
  const suggested = calculateSellPrice(product, regionId, 0);
  const lowerReference = Math.min(product.basePrice, suggested);
  const upperReference = Math.max(product.basePrice, suggested);
  return {
    min: Math.round(lowerReference * 0.2 * 100) / 100,
    max: Math.round(upperReference * 2 * 100) / 100,
  };
}

export function isValidSellingPrice(
  product: Product,
  regionId: RegionId,
  price: number,
): boolean {
  if (!Number.isFinite(price)) return false;
  const range = getSellingPriceRange(product, regionId);
  return price >= range.min && price <= range.max;
}

// ============================================================
// 运费
// ============================================================

export function calculateShippingCost(
  product: { volume: number; weight: number },
  quantity: number,
  regionId: RegionId,
): number {
  const region = getRegionConfig(regionId);
  const totalWeight = product.weight * quantity;
  const totalVolume = product.volume * quantity;

  const byWeight = totalWeight * region.shippingRates.perKg;
  const byVolume = totalVolume * region.shippingRates.perCubic;
  const minimum = region.minShippingCost ?? 5.99;

  return Math.round(Math.max(byWeight, byVolume, minimum) * 100) / 100;
}

// ============================================================
// 平台佣金
// ============================================================

export function calculatePlatformFee(orderAmount: number, regionId: RegionId): number {
  const region = getRegionConfig(regionId);
  return Math.round(orderAmount * region.platformFeeRate * 100) / 100;
}

// ============================================================
// 每日固定运营成本（租金 + 水电 + 基础人力）
// 随店铺等级上升：小摊贩便宜、规模化后固定开支吃掉毛利，
// 这也是"只靠自然流量挂机"无法通关的主要拖累（P3-7 标定）。
// ============================================================

export function calculateDailyOperatingCost(shopLevel: number): number {
  return Math.round(10 + shopLevel * 15);
}

/** 日固定成本：运营（含剧情倍率）+ 月薪日均 + 海外仓当日仓储。 */
export function calculateDailyFixedCost(
  state: Pick<GameState, 'player' | 'employees' | 'inventory'>,
  operatingMultiplier = 1,
): number {
  const operating = Math.round(calculateDailyOperatingCost(state.player.shopLevel) * operatingMultiplier);
  const salary = state.employees.reduce((sum, employee) => sum + employee.salary, 0) / 30;
  const storage = state.inventory
    .filter((item) => item.warehouseType === 'overseas' && item.quantity > 0)
    .reduce((sum, item) => sum + item.quantity * (item.storageFeePerDay || 0.05), 0);
  return round2(operating + salary + storage);
}

// ============================================================
// 海外仓仓储费
// ============================================================

export function calculateStorageFee(
  quantity: number,
  regionId: RegionId,
  daysStored: number,
): number {
  const region = getRegionConfig(regionId);
  let rate = region.overseasStorageFee;
  // 超过30天翻倍
  if (daysStored > 30) rate *= 2;
  return Math.round(quantity * rate * daysStored * 100) / 100;
}

// ============================================================
// 店铺等级升级所需
// ============================================================

export function getLevelUpRequirement(currentLevel: number): {
  revenueRequired: number;
  ordersRequired: number;
  goldCost: number;
} {
  // 营收/订单要求是「本等级周期内新增量」（ShopSystem 用 totalRevenue - levelStartRevenue 比较），
  // 原来写成 currentLevel * 3000 的累计门槛会出现“挂机 60 天后一天连升五级”的串门。
  // 每级新增 3000 / 50 单，与旧的累计梯度（3000/级、50 单/级）节奏一致。
  return {
    revenueRequired: 3000,
    ordersRequired: 50,
    // Lv1-3 保持线性费用，Lv4 起追加二次项，拉开高等级升级门槛。
    goldCost: currentLevel * 300 + Math.max(0, currentLevel - 3) * currentLevel * 150,
  };
}
