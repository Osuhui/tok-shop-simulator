// ============================================================
// 单位经济卡（P0-2）
// ------------------------------------------------------------
// 结算口径与 FinanceSystem 共用退款率、实际采购价和达人佣金；
// 头程与支付通道费仍只做 ≈ 估算，不混进游戏结算。
// ============================================================
import type { Product, RegionConfig, RegionId } from '../types';
import {
  calculatePriceDemandMultiplier,
  calculateRefundRate,
  calculateSellPrice,
  calculateShippingCost,
  getSellingPriceRange,
} from '../engine/formulas';
import { getRegionConfig } from '../data/regions';
import { round2 } from '../engine/cash';

const HEADWAY_RATE_PER_KG: Record<RegionId, number> = {
  SEA: 1.8,
  UK: 3.2,
  US: 4.5,
};

export const PAYMENT_FEE_RATE = 0.008;

export type UnitCostKey =
  | 'purchase'
  | 'headway'
  | 'commission'
  | 'influencerCommission'
  | 'paymentFee'
  | 'shipping'
  | 'returnAmortization'
  | 'codReject';

export interface UnitCostLine {
  key: UnitCostKey;
  label: string;
  amount: number;
  estimated: boolean;
  note?: string;
}

export interface UnitEconomicsInput {
  product: Product;
  region: RegionConfig;
  sellingPrice: number;
  quantity?: number;
  shippingMultiplier?: number;
  dailyFixedCost?: number;
  /** 实际采购单价，含身份与批量折扣；缺省时用商品标准成本。 */
  unitCost?: number;
  customerServiceCount?: number;
  /** 达人订单按成交额收取的佣金率；自然订单为 0。 */
  influencerCommissionRate?: number;
}

export interface UnitEconomicsResult {
  quantity: number;
  unitPrice: number;
  revenue: number;
  lines: UnitCostLine[];
  totalCost: number;
  /** 含 ≈ 项的保守毛利。 */
  grossProfit: number;
  grossMargin: number;
  /** 去掉 ≈ 项，与游戏真实结算同口径的单件贡献。 */
  settledGrossProfit: number;
  breakEvenPrice: number;
  realBreakEvenPrice: number;
  breakEvenDailyOrders: number;
  estimatedCost: number;
  /** 相对市场参考价，自然订单需求倍率。 */
  priceDemandMultiplier: number;
}

export function headwayRatePerKg(regionId: RegionId): number {
  return HEADWAY_RATE_PER_KG[regionId] ?? 3;
}

export function estimateHeadwayCost(product: Product, regionId: RegionId): number {
  return round2(headwayRatePerKg(regionId) * product.weight);
}

export function estimateShippingCost(
  product: Product,
  regionId: RegionId,
  shippingMultiplier = 1,
): number {
  return round2(calculateShippingCost(product, 1, regionId) * shippingMultiplier);
}

export function calculateBreakEvenPrice(input: {
  product: Product;
  region: RegionConfig;
  shippingMultiplier?: number;
  includeEstimated?: boolean;
  unitCost?: number;
  customerServiceCount?: number;
  influencerCommissionRate?: number;
}): number {
  const { product, region } = input;
  const purchase = input.unitCost ?? product.cost;
  const shipping = estimateShippingCost(product, region.id, input.shippingMultiplier ?? 1);
  const extra = input.includeEstimated ? estimateHeadwayCost(product, region.id) : 0;
  const refundRate = calculateRefundRate(region, input.customerServiceCount ?? 0);
  const influencerRate = Math.max(0, input.influencerCommissionRate ?? 0);
  const fixed = purchase + extra + shipping;
  const takeRate =
    region.platformFeeRate +
    refundRate +
    influencerRate +
    (input.includeEstimated ? PAYMENT_FEE_RATE : 0);
  // 货到付款（COD）市场：被拒收的单收不到货款，还要搭上货与运费，
  // 所以保本价必须把拒收率也摊进去，否则 SEA 的「保本价」会明显偏低。
  const codKeep = region.supportsCOD ? Math.max(0.01, 1 - region.codRejectRate) : 1;
  const denominator = (1 - takeRate) * codKeep;
  if (denominator <= 0.01) return Number.POSITIVE_INFINITY;
  return round2(fixed / denominator);
}

export interface ProfitablePriceSuggestion {
  /** 建议直接采用的售价（落在允许区间内，优先“市场参考价 / 真实保本价×1.2”中较高者） */
  price: number;
  /** 含 COD 拒收与 ≈ 项的真实保本价 */
  breakEvenPrice: number;
  /** 未受价格区间截断前的目标价 */
  targetPrice: number;
  /** 该售价是否不低于真实保本价（false = 这个站点卖这款货注定亏，建议换品） */
  viable: boolean;
  /** 目标价被售价区间上限截断 */
  clamped: boolean;
}

/**
 * 新手的「可盈利默认价」：市场参考价与真实保本价 ×(1+缓冲) 取高者，再收进允许售价区间。
 * 目的：首局默认上架就能赚钱，玩家先体验正反馈，再回头理解保本价与定价区间。
 */
export function suggestProfitableSellingPrice(
  product: Product,
  regionId: RegionId,
  healthScore = 5,
  opts: {
    unitCost?: number;
    marginBuffer?: number;
    shippingMultiplier?: number;
    customerServiceCount?: number;
  } = {},
): ProfitablePriceSuggestion {
  const region = getRegionConfig(regionId);
  const breakEvenPrice = calculateBreakEvenPrice({
    product,
    region,
    includeEstimated: true,
    unitCost: opts.unitCost,
    shippingMultiplier: opts.shippingMultiplier,
    customerServiceCount: opts.customerServiceCount,
  });
  const suggested = calculateSellPrice(product, regionId, healthScore);
  const marketReference = calculateSellPrice(product, regionId, 5);
  const marginBuffer = Math.max(0, opts.marginBuffer ?? 0.2);
  const targetPrice = round2(Math.max(suggested, breakEvenPrice * (1 + marginBuffer)));
  const range = getSellingPriceRange(product, regionId);
  // 超过本地市场参考价 2 倍就算「本地卖不动」：需求会被压到地板，不能当作新手默认解
  const localMarketCap = marketReference * 2;
  const canPriceProfitable = targetPrice <= localMarketCap + 0.01 && targetPrice <= range.max + 0.01;
  const viable = Number.isFinite(breakEvenPrice) && canPriceProfitable && targetPrice >= breakEvenPrice - 0.01;
  const safeSuggested = round2(Math.min(Math.max(suggested, range.min), range.max));
  return {
    price: viable ? round2(targetPrice) : safeSuggested,
    breakEvenPrice,
    targetPrice,
    viable,
    clamped: targetPrice > range.max + 0.01,
  };
}

export function computeUnitEconomics(input: UnitEconomicsInput): UnitEconomicsResult {
  const { product, region } = input;
  const quantity = Math.max(1, input.quantity ?? 1);
  const unitPrice = round2(input.sellingPrice);
  const revenue = round2(unitPrice * quantity);
  const purchaseUnitCost = input.unitCost ?? product.cost;
  const customerServiceCount = input.customerServiceCount ?? 0;
  const refundRate = calculateRefundRate(region, customerServiceCount);
  const influencerRate = Math.max(0, input.influencerCommissionRate ?? 0);

  const purchase = purchaseUnitCost * quantity;
  const headway = headwayRatePerKg(region.id) * product.weight * quantity;
  const commission = unitPrice * region.platformFeeRate * quantity;
  const influencerCommission = unitPrice * influencerRate * quantity;
  const paymentFee = unitPrice * PAYMENT_FEE_RATE * quantity;
  const shipping =
    calculateShippingCost(product, quantity, region.id) * (input.shippingMultiplier ?? 1);
  const returnAmortization = unitPrice * refundRate * quantity;

  const lines: UnitCostLine[] = [
    {
      key: 'purchase',
      label: '采购成本',
      amount: round2(purchase),
      estimated: false,
      note: input.unitCost === undefined ? '商品标准成本（旧存档）' : '实际采购单价 × 件数（已计入结算）',
    },
    {
      key: 'headway',
      label: '头程物流',
      amount: round2(headway),
      estimated: true,
      note: `按 ${headwayRatePerKg(region.id)} $/kg × 重量估算（P1 才进结算）`,
    },
    {
      key: 'commission',
      label: `平台佣金 ${(region.platformFeeRate * 100).toFixed(1)}%`,
      amount: round2(commission),
      estimated: false,
      note: '回款时按成交额扣（已计入结算）',
    },
    {
      key: 'paymentFee',
      label: '支付通道费',
      amount: round2(paymentFee),
      estimated: true,
      note: `按售价 ${(PAYMENT_FEE_RATE * 100).toFixed(1)}% 估算（P1 才进结算）`,
    },
    {
      key: 'shipping',
      label: '尾程运费',
      amount: round2(shipping),
      estimated: false,
      note: '发货时按重量/体积扣（已计入结算）',
    },
    {
      key: 'returnAmortization',
      label: `退款摊销 ${(refundRate * 100).toFixed(1)}%`,
      amount: round2(returnAmortization),
      estimated: false,
      note:
        customerServiceCount > 0
          ? `站点基础退货率 ${(region.returnRate * 100).toFixed(1)}%，已计入 ${customerServiceCount} 名客服的减免`
          : `按站点退货率 ${(refundRate * 100).toFixed(1)}% 摊销（回款后退款计入结算）`,
    },
  ];

  if (influencerRate > 0) {
    lines.splice(3, 0, {
      key: 'influencerCommission',
      label: `达人佣金 ${(influencerRate * 100).toFixed(1)}%`,
      amount: round2(influencerCommission),
      estimated: false,
      note: '达人订单回款时按成交额扣（已计入结算）',
    });
  }

  // 货到付款拒收：按成交口径的期望损耗（拒收单收不到货款、平台佣金也不收）
  const codRejectRate = region.supportsCOD ? region.codRejectRate : 0;
  if (codRejectRate > 0) {
    const codTakeRate = region.platformFeeRate + refundRate + influencerRate;
    const codRejectLoss =
      unitPrice * quantity * codRejectRate * Math.max(0, 1 - codTakeRate);
    lines.push({
      key: 'codReject',
      label: `COD 拒收损耗 ${(codRejectRate * 100).toFixed(0)}%`,
      amount: round2(codRejectLoss),
      estimated: false,
      note: '货到付款被拒收：货和运费打水漂，收不到货款（已计入结算）',
    });
  }

  const totalCost = round2(lines.reduce((sum, line) => sum + line.amount, 0));
  const grossProfit = round2(revenue - totalCost);
  const grossMargin = revenue > 0 ? grossProfit / revenue : 0;
  const estimatedCost = round2(
    lines.filter((line) => line.estimated).reduce((sum, line) => sum + line.amount, 0),
  );
  const settledGrossProfit = round2(grossProfit + estimatedCost);

  const breakEvenPrice = calculateBreakEvenPrice({
    product,
    region,
    shippingMultiplier: input.shippingMultiplier ?? 1,
    unitCost: purchaseUnitCost,
    customerServiceCount,
    influencerCommissionRate: influencerRate,
  });
  const realBreakEvenPrice = calculateBreakEvenPrice({
    product,
    region,
    shippingMultiplier: input.shippingMultiplier ?? 1,
    includeEstimated: true,
    unitCost: purchaseUnitCost,
    customerServiceCount,
    influencerCommissionRate: influencerRate,
  });

  const dailyFixedCost = Math.max(0, input.dailyFixedCost ?? 0);
  const unitProfit = round2(unitPrice - totalCost / quantity);
  const breakEvenDailyOrders =
    unitProfit > 0 ? Math.ceil(dailyFixedCost / unitProfit) : Number.POSITIVE_INFINITY;

  return {
    quantity,
    unitPrice,
    revenue,
    lines,
    totalCost,
    grossProfit,
    grossMargin,
    settledGrossProfit,
    breakEvenPrice,
    realBreakEvenPrice,
    breakEvenDailyOrders,
    estimatedCost,
    priceDemandMultiplier: calculatePriceDemandMultiplier(product, region.id, unitPrice),
  };
}

export function describePriceHealth(result: UnitEconomicsResult): {
  level: 'good' | 'thin' | 'loss';
  text: string;
} {
  const settledUnitProfit = round2(result.settledGrossProfit / result.quantity);
  const conservativeUnitProfit = round2(result.grossProfit / result.quantity);
  if (result.grossProfit < 0) {
    return {
      level: 'loss',
      text:
        settledUnitProfit < 0
          ? `按结算口径每卖一件约亏 $${Math.abs(settledUnitProfit).toFixed(2)}——卖得越多亏得越多。`
          : `按含 ≈ 项的保守口径每件亏 $${Math.abs(conservativeUnitProfit).toFixed(2)}；游戏结算仍可能盈利，但现实利润缓冲不足。`,
    };
  }
  if (result.grossMargin < 0.15) {
    return {
      level: 'thin',
      text: `保守毛利率只有 ${(result.grossMargin * 100).toFixed(1)}%，一次退货或一轮广告就能吃掉全部利润。`,
    };
  }
  return {
    level: 'good',
    text: `保守毛利率 ${(result.grossMargin * 100).toFixed(1)}%，单件贡献 $${conservativeUnitProfit.toFixed(2)}。`,
  };
}
