// ============================================================
// 财务结算系统（现金制）
// ------------------------------------------------------------
// 口径约定（docs/plans/Repair_Plan_2026-11-03.md ADR-3）：
// - 所有现金流经 engine/cash.ts 的 addCash 落账，报表只做"聚合"，不另算一套数字；
// - 采购成本在购买当日入账（sourcing），运费在发货当日入账（shipping），
//   因此结算日不再重复计入这两项（旧实现会把它们二次计进 expenses）；
// - 流转税为"代收代缴"：订单回款时把税额记入 taxOwed 负债，缴税时才出账；
// - 恒等式：Δgold == netProfit + financingNet + taxNet。
// ============================================================
import type { GameState, Order, InventoryItem } from '../types';
import {
  calculateDailyOperatingCost,
  calculateExpectedPaymentDay,
  calculatePlatformFee,
  calculatePriceDemandMultiplier,
  calculateRefundRate,
} from '../engine/formulas';
import { getRegionConfig } from '../data/regions';
import { getProduct } from '../data/products';
import { seasonForDay } from '../data/seasonConfig';
import { isShopOpen } from './OpeningSystem';
import { buildAvailableStock, reserveStock } from './InventorySystem';
import { addCash, ledgerForDay, summarizeLedger, round2 } from '../engine/cash';
import { getTaxRule } from '../data/taxRules';
import { computeNetWorth } from '../engine/valuation';
import { getActiveRuleMults } from '../engine/StoryDirector';
import { getActiveBuffMults } from './MarketResearchSystem';

export interface DailyFinanceReport {
  day: number;
  /** 收入明细（不含代收税金） */
  revenue: {
    orderPayments: number;
    other: number;
  };
  /** 支出明细（正数） */
  expenses: {
    refunds: number;
    platformFees: number;
    influencerCommissions: number;
    storageFees: number;
    operatingCost: number;
    salary: number;
    marketing: number;
    sourcing: number;
    shipping: number;
    fines: number;
    other: number;
  };
  /** 融资（本金进出，不计入经营利润） */
  financing: {
    loansIn: number;
    loansOut: number;
    penalties: number;
  };
  /** 代收代缴税金 */
  tax: {
    collected: number;
    paid: number;
  };
  /** 经营利润 */
  netProfit: number;
  /** 当日现金净变动（== 当日 Δgold） */
  cashDelta: number;
}

export const FinanceSystem = {
  /**
   * 每日结算：回款、代收税金、平台佣金、达人佣金、退款、仓储费、固定运营成本。
   * 采购与运费已在发生时入账，这里不再重复。
   */
  dailySettle(
    state: GameState,
    orders: Order[],
    inventory: InventoryItem[],
    day: number,
  ): { state: GameState; report: DailyFinanceReport; paymentReceived: number } {
    const region = getRegionConfig(state.player.currentRegion);
    let next = state;

    const settledOrders = orders.filter(
      (o) => o.status === 'delivered' && o.expectedPaymentDay <= day && !o.paid,
    );

    // --- 货到付款拒收：COD 订单在签收环节有一定概率被拒（不产生回款；已发出的商品视为拒收损耗，不回补库存也不退款）---
    const rejectedIds = new Set<string>();
    for (const o of settledOrders) {
      if (o.isCOD && Math.random() < region.codRejectRate) {
        rejectedIds.add(o.orderId);
      }
    }

    // --- 回款（含代收税金）---
    // 口径：售价 totalAmount 不含税，税额 taxAmount 随回款一并收取并形成代收负债 taxOwed。
    // 注意：下方退款只退 totalAmount、不冲减 taxCollected/taxOwed —— 代收的税仍由商家代缴给税局，
    // 商家最终净损失是"货 + 退给顾客的货款"，而不是税；这是现金制下刻意保留的口径。
    let paymentReceived = 0;
    let taxCollected = 0;
    for (const o of settledOrders) {
      if (rejectedIds.has(o.orderId)) continue;
      const tax = o.taxAmount ?? 0;
      next = addCash(next, o.totalAmount, 'orderRevenue', { label: o.orderId, day });
      if (tax > 0) {
        next = addCash(next, tax, 'taxCollected', { label: o.orderId, day });
        next = { ...next, tax: { ...next.tax, taxOwed: round2(next.tax.taxOwed + tax) } };
        taxCollected = round2(taxCollected + tax);
      }
      paymentReceived = round2(paymentReceived + o.totalAmount + tax);
    }

    // --- 退款（客服降低退货率；被拒收的单不再走退款）---
    const csCount = state.employees.filter((e) => e.role === 'cs').length;
    const refundRate = calculateRefundRate(region, csCount);
    for (const o of settledOrders) {
      if (rejectedIds.has(o.orderId)) continue;
      if (Math.random() < refundRate) {
        next = addCash(next, -o.totalAmount, 'refund', { label: o.orderId, day });
        paymentReceived = round2(paymentReceived - o.totalAmount);
      }
    }

    // --- 平台佣金 / 达人佣金 ---
    for (const o of settledOrders) {
      if (rejectedIds.has(o.orderId)) continue;
      const fee = calculatePlatformFee(o.totalAmount, o.region);
      next = addCash(next, -fee, 'platformFee', { label: o.orderId, day });
      if (o.influencerId && o.influencerCommission) {
        next = addCash(next, -o.totalAmount * o.influencerCommission, 'influencerCommission', {
          label: o.influencerId,
          day,
        });
      }
    }

    // 被拒收的订单转为 cancelled，避免下一日重复判定
    if (rejectedIds.size > 0) {
      next = {
        ...next,
        orders: next.orders.map((o) =>
          rejectedIds.has(o.orderId) ? { ...o, status: 'cancelled' as const } : o,
        ),
      };
    }

    // --- 仓储费 / 固定运营成本 ---
    const storageFees = round2(
      inventory
        .filter((i) => i.warehouseType === 'overseas' && i.quantity > 0)
        .reduce((sum, i) => sum + i.quantity * (i.storageFeePerDay || 0.05), 0),
    );
    if (storageFees > 0) next = addCash(next, -storageFees, 'storage', { day });

    // 剧情规则效果：cost_mult（附录 C.2.2）
    const { costMult } = getActiveRuleMults(state);
    const baseOperatingCost = calculateDailyOperatingCost(state.player.shopLevel);
    const operatingCost = Math.round(baseOperatingCost * costMult.operating);
    next = addCash(next, -operatingCost, 'operating', { day });

    // 促销费用（Phase 2-2）：活跃促销的每日平台费
    const activePromotions = (next.promotions ?? []).filter(
      p => day > p.startedDay && day <= p.startedDay + p.durationDays
    );
    const promotionCost = activePromotions.reduce((sum, p) => sum + p.costPerDay, 0);
    if (promotionCost > 0) {
      next = addCash(next, -promotionCost, 'marketing', { label: '促销费用', day });
    }

    const summary = summarizeLedger(ledgerForDay(next, day));
    return {
      state: next,
      report: buildReport(day, summary),
      paymentReceived,
    };
  },

  /** 自然流量生成订单 */
  generateOrganicOrders(state: GameState, day: number): Order[] {
    // 开业封锁：未办齐开业证件的店铺不产生自然流量（达人订单在 store 层同样被 gate）
    if (!isShopOpen(state)) return [];

    // 首单保底：开业后如果从未有过订单，保证前3天每天至少来3单（让玩家快速体验完整循环）
    const hasAnyOrders = state.orders.length > 0;
    const guaranteeFirstOrders = !hasAnyOrders && day <= 5;

    const region = getRegionConfig(state.player.currentRegion);
    const pressure = state.competitionPressure ?? 1;
    const opsBoost = 1 + 0.25 * state.employees.filter((e) => e.role === 'ops').length + 0.2 * state.campaigns.filter((c) => c.type === 'seo').length;
    // 店铺等级增益：高等级带来品牌势能，自然流量随等级提升（让"升级"成为正向投资而非现金黑洞）
    const levelBoost = 1 + 0.06 * (state.player.shopLevel - 1);
    // 剧情规则效果：traffic_mult（附录 C.2.2）
    const { trafficMult: storyTrafficMult } = getActiveRuleMults(state);
    // 选品研究增益：traffic_boost（Phase 2-3）
    const { trafficMult, conversionMult } = getActiveBuffMults(state);
    const baseTraffic = Math.floor(
      (region.dailyOrganicTraffic + Math.floor(state.player.reputation / 20)) *
        pressure *
        opsBoost *
        seasonForDay(state.player.day).demandMultiplier *
        levelBoost *
        storyTrafficMult *
        trafficMult,
    );
    // 转化率增益：额外生成订单
    const traffic = Math.floor(baseTraffic * conversionMult);

    // 只有"已上架 + 有可售余量"的库存才能承接新订单（ADR-1）
    const availableStock = buildAvailableStock(state);
    const availableProducts = state.inventory.filter(
      (i) => (i.isListed ?? false)
        && (availableStock.get(`${i.productId}:${i.warehouseType}`) ?? 0) > 0,
    );
    if (availableProducts.length === 0) return [];

    const taxRate = getTaxRule(state.player.currentRegion).rate;
    const orders: Order[] = [];
    const pushOrder = (item: InventoryItem, quantity: number, price: number, orderId: string, promotionId?: string) => {
      const totalAmount = round2(price * quantity);
      orders.push({
        orderId,
        productId: item.productId,
        productName: getProduct(item.productId)?.name ?? item.productId,
        quantity,
        unitPrice: round2(price),
        totalAmount,
        taxAmount: round2(totalAmount * taxRate),
        shippingCost: 0,
        platformFeeRate: region.platformFeeRate,
        status: 'pending',
        shippingType: item.warehouseType,
        region: state.player.currentRegion,
        createdAt: day,
        deadline: day + 2,
        isCOD: region.supportsCOD,
        expectedPaymentDay: calculateExpectedPaymentDay(state, day),
        promotionId,
      });
    };

    for (let i = 0; i < traffic; i++) {
      const invItem = availableProducts[Math.floor(Math.random() * availableProducts.length)];
      const stockKey = `${invItem.productId}:${invItem.warehouseType}`;
      if ((availableStock.get(stockKey) ?? 0) <= 0) continue;
      const qty = 1 + (state.player.shopLevel >= 5 && Math.random() < 0.2 ? 1 : 0);
      const unitPrice = invItem.sellingPrice ?? (
        invItem.warehouseType === 'overseas'
          ? region.customerPriceRange[1] * (0.8 + Math.random() * 0.2)
          : region.customerPriceRange[0] + Math.random() * (region.customerPriceRange[1] - region.customerPriceRange[0])
      );
      const activePromo = (state.promotions ?? []).find(
        p => p.productId === invItem.productId &&
             p.warehouseType === invItem.warehouseType &&
             day > p.startedDay &&
             day <= p.startedDay + p.durationDays
      );
      const finalUnitPrice = activePromo
        ? round2(unitPrice * (1 - activePromo.discountPercent / 100))
        : unitPrice;
      const product = getProduct(invItem.productId);
      const demandMultiplier = product && invItem.sellingPrice !== undefined
        ? calculatePriceDemandMultiplier(product, state.player.currentRegion, finalUnitPrice)
        : 1;
      if (demandMultiplier < 1 && Math.random() >= demandMultiplier) continue;

      const actualQty = reserveStock(availableStock, invItem.productId, invItem.warehouseType, qty);
      if (actualQty <= 0) continue;
      pushOrder(invItem, actualQty, finalUnitPrice, `ORG-${day}-${i}`);

      if (activePromo) {
        if (Math.random() < getPromotionBoost(activePromo.discountPercent)) {
          const extraQty = reserveStock(availableStock, invItem.productId, invItem.warehouseType, 1);
          if (extraQty > 0) {
            pushOrder(invItem, extraQty, finalUnitPrice, `ORG-PROMO-${day}-${i}`, activePromo.id);
          }
        }
      }

      if (demandMultiplier > 1 && Math.random() < demandMultiplier - 1) {
        const extraQty = reserveStock(availableStock, invItem.productId, invItem.warehouseType, 1);
        if (extraQty > 0) pushOrder(invItem, extraQty, finalUnitPrice, `ORG-PRICE-${day}-${i}`);
      }
    }

    // 首单保底：如果正常流量没产生订单，强制生成3单
    if (guaranteeFirstOrders && orders.length === 0 && availableProducts.length > 0) {
      for (let g = 0; g < 3; g++) {
        const invItem = availableProducts[g % availableProducts.length];
        const actualQty = reserveStock(availableStock, invItem.productId, invItem.warehouseType, 1);
        if (actualQty <= 0) continue;
        const unitPrice = invItem.sellingPrice ?? (
          invItem.warehouseType === 'overseas'
            ? region.customerPriceRange[1] * 0.9
            : (region.customerPriceRange[0] + region.customerPriceRange[1]) / 2
        );
        const totalAmount = round2(unitPrice * actualQty);
        orders.push({
          orderId: `ORG-GUARANTEE-${day}-${g}`,
          productId: invItem.productId,
          productName: getProduct(invItem.productId)?.name ?? invItem.productId,
          quantity: actualQty,
          unitPrice: round2(unitPrice),
          totalAmount,
          taxAmount: round2(totalAmount * taxRate),
          shippingCost: 0,
          platformFeeRate: region.platformFeeRate,
          status: 'pending',
          shippingType: invItem.warehouseType,
          region: state.player.currentRegion,
          createdAt: day,
          deadline: day + 2,
          isCOD: region.supportsCOD,
          expectedPaymentDay: calculateExpectedPaymentDay(state, day),
        });
      }
    }

    return orders;
  },
};

export function getPromotionBoost(discountPercent: number): number {
  return round2((discountPercent / 100) * 2 * 0.7);
}

export function applyInvestorShare(state: GameState, day: number): GameState {
  const pact = state.pact;
  if (!pact || pact.kind === 'exclusive' || pact.kind === 'sold' || !pact.share) return state;
  const summary = summarizeLedger(ledgerForDay(state, day));
  if (summary.netProfit <= 0) return state;
  const share = round2(summary.netProfit * pact.share);
  const label = pact.kind === 'investor' ? '融资利润分成' : '合伙人利润分成';
  return addCash(state, -share, 'investorShare', { day, label });
}

/** 出售店铺：把净资产的 20% 溢价一次性入账（幂等，避免重复发放） */
export function applySaleProceeds(state: GameState): GameState {
  if (!state.storyFlags?.sold_business || state.storyFlags.sale_premium_paid) return state;
  const premium = round2(computeNetWorth(state) * 0.2);
  const paid = addCash(state, premium, 'otherRevenue', { day: state.player.day, label: '店铺出售溢价' });
  return { ...paid, storyFlags: { ...paid.storyFlags, sale_premium_paid: true } };
}

export function buildReport(day: number, summary: ReturnType<typeof summarizeLedger>): DailyFinanceReport {
  const ex = summary.expenses;
  return {
    day,
    revenue: {
      orderPayments: summary.orderPayments,
      other: summary.otherRevenue,
    },
    expenses: {
      refunds: summary.refunds,
      platformFees: ex.platformFee ?? 0,
      influencerCommissions: ex.influencerCommission ?? 0,
      storageFees: ex.storage ?? 0,
      operatingCost: ex.operating ?? 0,
      salary: ex.salary ?? 0,
      marketing: ex.marketing ?? 0,
      sourcing: ex.sourcing ?? 0,
      shipping: ex.shipping ?? 0,
      fines: ex.fine ?? 0,
      other: round2(
        (ex.certificate ?? 0) +
          (ex.upgrade ?? 0) +
          (ex.customerService ?? 0) +
          (ex.eventExpense ?? 0) +
          (ex.investorShare ?? 0) +
          (ex.otherExpense ?? 0),
      ),
    },
    financing: {
      loansIn: summary.loansIn,
      loansOut: summary.loansOut,
      penalties: summary.loanPenalties,
    },
    tax: {
      collected: summary.taxCollected,
      paid: summary.taxPaid,
    },
    netProfit: summary.netProfit,
    cashDelta: summary.cashDelta,
  };
}
