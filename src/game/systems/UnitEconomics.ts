// ============================================================
// 单位经济卡（P0-2）
// ------------------------------------------------------------
// 目标（Improvement_Plan_v2 附录 B）：让玩家能回答"这一单到底赚多少"，
// 并把"保本价"变成定价时的硬约束，而不是拍脑袋。
//
// 口径诚实性（重要）：
// - ✅ 已进入真实结算的项：采购、平台佣金、尾程运费、退款/退货摊销
// - ≈ 仅展示、P1 才进结算的项：头程物流、支付通道费
//   这两项用系数估算并在 UI 上标 `≈`，避免玩家以为"结算里已经扣了"。
// - 保本价按"全成本"算（含 ≈ 项），因此它是**保守**的保本价：
//   真实结算的毛利会略高于卡面毛利，宁可少赚也不要玩家以为能赚。
// ============================================================
import type { Product, RegionConfig, RegionId } from '../types';
import { calculateShippingCost } from '../engine/formulas';
import { round2 } from '../engine/cash';

/** 头程（国内 → 海外仓/口岸）估算费率，$ / kg。P1 前不进结算，只用于教学估算。 */
const HEADWAY_RATE_PER_KG: Record<RegionId, number> = {
  SEA: 1.8,
  UK: 3.2,
  US: 4.5,
};

/** 支付通道费（收单/结汇）估算费率。P1 前不进结算。 */
export const PAYMENT_FEE_RATE = 0.008;

export type UnitCostKey =
  | 'purchase'
  | 'headway'
  | 'commission'
  | 'paymentFee'
  | 'shipping'
  | 'returnAmortization';

export interface UnitCostLine {
  key: UnitCostKey;
  label: string;
  /** 正数（成本绝对值） */
  amount: number;
  /** true = 目前只在卡上估算，尚未进入真实结算（P1 才接入） */
  estimated: boolean;
  note?: string;
}

export interface UnitEconomicsInput {
  product: Product;
  region: RegionConfig;
  sellingPrice: number;
  /** 成交件数，默认 1（卡面按"单件"讲解） */
  quantity?: number;
  /** 承运商运费倍率（Fulfillment 里的 shippingMultiplier），默认 1 */
  shippingMultiplier?: number;
  /** 每日固定成本（运营 + 人工 + 仓储），用于算"日盈亏平衡单量" */
  dailyFixedCost?: number;
}

export interface UnitEconomicsResult {
  quantity: number;
  unitPrice: number;
  revenue: number;
  lines: UnitCostLine[];
  totalCost: number;
  /** 毛利 = 售价 − 全部成本项（含 ≈ 头程/支付费，口径保守） */
  grossProfit: number;
  /** 毛利率 = 毛利 / 售价（0..1） */
  grossMargin: number;
  /** 财务页实际会看到的毛利（不含 ≈ 项，与真实结算同口径） */
  settledGrossProfit: number;
  /** 保本价（结算口径）：与游戏/真实结算同口径，卖到这个价刚好不亏 */
  breakEvenPrice: number;
  /** 真实保本价（含头程与支付费估算）：比结算口径更高，是"现实里"的底线 */
  realBreakEvenPrice: number;
  /** 日盈亏平衡单量（毛利<=0 时为 Infinity） */
  breakEvenDailyOrders: number;
  /** 其中"仅估算、未进结算"的成本合计 */
  estimatedCost: number;
}

/** 头程费率（按区域） */
export function headwayRatePerKg(regionId: RegionId): number {
  return HEADWAY_RATE_PER_KG[regionId] ?? 3;
}

/** 单件头程估算 */
export function estimateHeadwayCost(product: Product, regionId: RegionId): number {
  return round2(headwayRatePerKg(regionId) * product.weight);
}

/** 单件尾程运费（含承运商倍率） */
export function estimateShippingCost(
  product: Product,
  regionId: RegionId,
  shippingMultiplier = 1,
): number {
  return round2(calculateShippingCost(product, 1, regionId) * shippingMultiplier);
}

/**
 * 保本价 = (采购 + 头程 + 尾程) / (1 − 佣金率 − 支付费率 − 退货率)
 * 分母来自"按售价比例抽走"的三项：平台佣金、支付通道费、退货摊销。
 *
 * @param includeEstimated false（默认）= 结算口径，只算真正会扣的钱，与财务对得上；
 *                         true = 全成本口径（含头程/支付费），更保守，对应"现实中的保本价"。
 */
export function calculateBreakEvenPrice(input: {
  product: Product;
  region: RegionConfig;
  shippingMultiplier?: number;
  includeEstimated?: boolean;
}): number {
  const { product, region } = input;
  const shipping = estimateShippingCost(product, region.id, input.shippingMultiplier ?? 1);
  const extra = input.includeEstimated ? estimateHeadwayCost(product, region.id) : 0;
  const fixed = product.cost + extra + shipping;
  const takeRate =
    region.platformFeeRate + region.returnRate + (input.includeEstimated ? PAYMENT_FEE_RATE : 0);
  const denominator = 1 - takeRate;
  // 抽成率 >= 100% 的极端配置下没有有限保本价
  if (denominator <= 0.01) return Number.POSITIVE_INFINITY;
  return round2(fixed / denominator);
}

/** 计算一张单位经济卡 */
export function computeUnitEconomics(input: UnitEconomicsInput): UnitEconomicsResult {
  const { product, region } = input;
  const quantity = Math.max(1, input.quantity ?? 1);
  const unitPrice = round2(input.sellingPrice);
  const revenue = round2(unitPrice * quantity);

  const purchase = product.cost * quantity;
  const headway = headwayRatePerKg(region.id) * product.weight * quantity;
  const commission = unitPrice * region.platformFeeRate * quantity;
  const paymentFee = unitPrice * PAYMENT_FEE_RATE * quantity;
  const shipping =
    calculateShippingCost(product, quantity, region.id) * (input.shippingMultiplier ?? 1);
  const returnAmortization = unitPrice * region.returnRate * quantity;

  const lines: UnitCostLine[] = [
    {
      key: 'purchase',
      label: '采购成本',
      amount: round2(purchase),
      estimated: false,
      note: '进货价 × 件数（已计入结算）',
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
      label: '退货摊销',
      amount: round2(returnAmortization),
      estimated: false,
      note: `按站点退货率 ${(region.returnRate * 100).toFixed(0)}% 摊销（回款后退款计入结算）`,
    },
  ];

  const totalCost = round2(lines.reduce((sum, line) => sum + line.amount, 0));
  const grossProfit = round2(revenue - totalCost);
  const grossMargin = revenue > 0 ? grossProfit / revenue : 0;
  const estimatedCost = round2(
    lines.filter((line) => line.estimated).reduce((sum, line) => sum + line.amount, 0),
  );
  // 与真实结算同口径：去掉尚未进结算的 ≈ 项
  const settledGrossProfit = round2(grossProfit + estimatedCost);

  const breakEvenPrice = calculateBreakEvenPrice({
    product,
    region,
    shippingMultiplier: input.shippingMultiplier ?? 1,
  });
  const realBreakEvenPrice = calculateBreakEvenPrice({
    product,
    region,
    shippingMultiplier: input.shippingMultiplier ?? 1,
    includeEstimated: true,
  });

  const dailyFixedCost = Math.max(0, input.dailyFixedCost ?? 0);
  // 单件毛利（不含数量分摊），用于日盈亏平衡单量；用保守口径（含 ≈ 项）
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
  };
}

/** 把"售价 → 毛利"画成建议：用于试算器给一句人话结论 */
export function describePriceHealth(result: UnitEconomicsResult): {
  level: 'good' | 'thin' | 'loss';
  text: string;
} {
  if (result.grossProfit < 0) {
    return {
      level: 'loss',
      text: `当前售价低于保本价，每单亏 $${Math.abs(result.grossProfit).toFixed(2)}——卖得越多亏得越多。`,
    };
  }
  if (result.grossMargin < 0.15) {
    return {
      level: 'thin',
      text: `毛利只有 ${(result.grossMargin * 100).toFixed(1)}%，一次退货或一轮广告就能吃掉全部利润。`,
    };
  }
  return {
    level: 'good',
    text: `毛利 ${(result.grossMargin * 100).toFixed(1)}%，单件赚 $${result.grossProfit.toFixed(2)}。`,
  };
}
