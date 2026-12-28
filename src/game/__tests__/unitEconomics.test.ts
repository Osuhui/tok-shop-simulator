// ============================================================
// 单位经济卡测试（P0-2 验收）
// ------------------------------------------------------------
// 验收口径（Improvement_Plan_v2 附录 B）：
//  - 玩家能在面板上答出"这单赚多少"
//  - 保本价与真实结算误差 < 10%
// 为此卡面同时给出两个保本价：
//  · 保本价（结算口径）：与财务流水同口径
//  · 真实保本价（含 ≈ 头程/支付费）：更保守，是现实里的底线
// ============================================================
import { describe, it, expect } from 'vitest';
import {
  computeUnitEconomics,
  calculateBreakEvenPrice,
  describePriceHealth,
  estimateHeadwayCost,
  estimateShippingCost,
  PAYMENT_FEE_RATE,
} from '../systems/UnitEconomics';
import { getProduct } from '../data/products';
import { getRegionConfig } from '../data/regions';
import { calculatePriceDemandMultiplier, calculateRefundRate, calculateSellPrice } from '../engine/formulas';
import { generateInitialState } from '../stateFactory';
import { suggestProfitableSellingPrice } from '../systems/UnitEconomics';

const product = getProduct('prod_stanup_cup')!;
const uk = getRegionConfig('UK');

describe('UnitEconomics 单位经济卡', () => {
  it('毛利 = 售价 − 采购 − 头程 − 佣金 − 支付费 − 尾程 − 退货摊销', () => {
    const price = 30;
    const result = computeUnitEconomics({ product, region: uk, sellingPrice: price });

    const expected =
      price -
      product.cost -
      estimateHeadwayCost(product, 'UK') -
      price * uk.platformFeeRate -
      price * PAYMENT_FEE_RATE -
      estimateShippingCost(product, 'UK') -
      price * uk.returnRate;

    expect(result.grossProfit).toBeCloseTo(expected, 1);
    expect(result.lines).toHaveLength(6);
    expect(result.totalCost).toBeCloseTo(price - expected, 1);
  });

  it('把售价设成保本价（结算口径）时，结算毛利约为 0', () => {
    const breakEven = calculateBreakEvenPrice({ product, region: uk });
    const result = computeUnitEconomics({ product, region: uk, sellingPrice: breakEven });
    expect(Math.abs(result.settledGrossProfit)).toBeLessThan(0.05);
  });

  it('结算口径保本价与真实结算误差 < 10%', () => {
    const breakEven = calculateBreakEvenPrice({ product, region: uk });

    // 真实结算会扣的项：佣金、尾程运费、退货摊销（采购在进货时已扣）
    const settledProfit =
      breakEven -
      product.cost -
      breakEven * uk.platformFeeRate -
      estimateShippingCost(product, 'UK') -
      breakEven * uk.returnRate;

    expect(settledProfit).toBeGreaterThanOrEqual(0);
    expect(settledProfit / breakEven).toBeLessThan(0.1);
  });

  it('真实保本价（含≈项）高于结算口径 —— 保守口径不会让玩家高估利润', () => {
    const settled = calculateBreakEvenPrice({ product, region: uk });
    const real = calculateBreakEvenPrice({ product, region: uk, includeEstimated: true });
    expect(real).toBeGreaterThan(settled);

    const result = computeUnitEconomics({ product, region: uk, sellingPrice: settled });
    expect(result.breakEvenPrice).toBe(settled);
    expect(result.realBreakEvenPrice).toBe(real);
    // 卡面毛利（保守）≤ 结算口径毛利
    expect(result.grossProfit).toBeLessThanOrEqual(result.settledGrossProfit);
  });

  it('售价低于保本价时判为亏损，并给出人话结论', () => {
    const breakEven = calculateBreakEvenPrice({ product, region: uk });
    const bad = computeUnitEconomics({ product, region: uk, sellingPrice: breakEven * 0.7 });
    expect(bad.grossProfit).toBeLessThan(0);
    const health = describePriceHealth(bad);
    expect(health.level).toBe('loss');
    expect(health.text).toContain('结算口径');
  });

  it('实际采购折扣会进入毛利和保本价，不丢在标准成本里', () => {
    const discounted = computeUnitEconomics({ product, region: uk, sellingPrice: 30, unitCost: product.cost * 0.8 });
    const standard = computeUnitEconomics({ product, region: uk, sellingPrice: 30 });
    expect(discounted.settledGrossProfit).toBeGreaterThan(standard.settledGrossProfit);
    expect(calculateBreakEvenPrice({ product, region: uk, unitCost: product.cost * 0.8 })).toBeLessThan(
      calculateBreakEvenPrice({ product, region: uk }),
    );
  });

  it('客服减免后的退款率与结算共用，达人佣金计入单件贡献', () => {
    const result = computeUnitEconomics({
      product,
      region: uk,
      sellingPrice: 30,
      customerServiceCount: 2,
      influencerCommissionRate: 0.15,
    });
    const refund = result.lines.find((line) => line.key === 'returnAmortization');
    const influencer = result.lines.find((line) => line.key === 'influencerCommission');
    expect(refund?.amount).toBeCloseTo(30 * calculateRefundRate(uk, 2), 2);
    expect(influencer?.amount).toBe(4.5);
    expect(result.breakEvenPrice).toBeGreaterThan(
      calculateBreakEvenPrice({ product, region: uk, customerServiceCount: 2 }),
    );
  });

  it('市场参考价为中性，降价提升需求且倍率有上限', () => {
    const reference = calculateSellPrice(product, 'UK', 5);
    expect(calculatePriceDemandMultiplier(product, 'UK', reference)).toBe(1);
    expect(calculatePriceDemandMultiplier(product, 'UK', reference * 0.8)).toBeGreaterThan(1);
    expect(calculatePriceDemandMultiplier(product, 'UK', reference * 1.2)).toBeLessThan(1);
    expect(calculatePriceDemandMultiplier(product, 'UK', 0.01)).toBeLessThanOrEqual(1.6);
    expect(calculatePriceDemandMultiplier(product, 'UK', 0)).toBe(0);
  });

  it('多件亏损结论按单件计算，不把整单亏损误写成单件亏损', () => {
    const breakEven = calculateBreakEvenPrice({ product, region: uk });
    const result = computeUnitEconomics({ product, region: uk, sellingPrice: breakEven * 0.7, quantity: 3 });
    expect(describePriceHealth(result).text).toContain(
      `每卖一件约亏 $${Math.abs(result.settledGrossProfit / 3).toFixed(2)}`,
    );
  });

  it('毛利率过薄（<15%）会给出警告而不是"赚了"', () => {
    const realBreakEven = calculateBreakEvenPrice({ product, region: uk, includeEstimated: true });
    const thin = computeUnitEconomics({ product, region: uk, sellingPrice: realBreakEven + 0.5 });
    expect(describePriceHealth(thin).level).toBe('thin');
  });

  it('日盈亏平衡单量 = 固定成本 / 单件毛利（向上取整）', () => {
    const price = 40;
    const result = computeUnitEconomics({
      product,
      region: uk,
      sellingPrice: price,
      dailyFixedCost: 100,
    });
    const unitProfit = price - result.totalCost;
    expect(unitProfit).toBeGreaterThan(0);
    expect(result.breakEvenDailyOrders).toBe(Math.ceil(100 / unitProfit));
  });

  it('毛利为负时平衡单量不可达（Infinity），而不是 0 或负数', () => {
    const result = computeUnitEconomics({
      product,
      region: uk,
      sellingPrice: 1,
      dailyFixedCost: 100,
    });
    expect(result.grossProfit).toBeLessThan(0);
    expect(result.breakEvenDailyOrders).toBe(Number.POSITIVE_INFINITY);
  });

  it('只有头程与支付通道费标 ≈（其余项已进真实结算）', () => {
    const result = computeUnitEconomics({ product, region: uk, sellingPrice: 30 });
    const estimated = result.lines.filter((l) => l.estimated).map((l) => l.key);
    expect(estimated.sort()).toEqual(['headway', 'paymentFee']);
    expect(result.estimatedCost).toBeGreaterThan(0);
    // 结算口径毛利 = 保守毛利 + ≈ 项（口径差必须能对上账）
    expect(result.settledGrossProfit).toBeCloseTo(result.grossProfit + result.estimatedCost, 2);
  });

  it('承运商运费倍率会同时影响毛利与保本价', () => {
    const normal = computeUnitEconomics({ product, region: uk, sellingPrice: 30, shippingMultiplier: 1 });
    const peak = computeUnitEconomics({ product, region: uk, sellingPrice: 30, shippingMultiplier: 1.5 });
    expect(peak.grossProfit).toBeLessThan(normal.grossProfit);
    expect(calculateBreakEvenPrice({ product, region: uk, shippingMultiplier: 1.5 })).toBeGreaterThan(
      calculateBreakEvenPrice({ product, region: uk, shippingMultiplier: 1 }),
    );
  });

  it('多件成交：营收等比放大，运费因最低收费被摊薄（单件成本下降）', () => {
    const single = computeUnitEconomics({ product, region: uk, sellingPrice: 30 });
    const triple = computeUnitEconomics({ product, region: uk, sellingPrice: 30, quantity: 3 });

    expect(triple.revenue).toBeCloseTo(single.revenue * 3, 1);
    // 尾程有 $5.99 最低收费：一件也是 5.99，三件还是 5.99（按重量算时可能更高），
    // 所以单件成本不会等比上升——这是真实的"一张面单发多件更划算"。
    expect(triple.totalCost / 3).toBeLessThanOrEqual(single.totalCost);
    expect(triple.grossProfit).toBeGreaterThan(single.grossProfit * 3 - 0.01);
  });

  it('SEA 货到付款：COD 拒收损耗进成本，保本价按拒收率抬高', () => {
    const sea = getRegionConfig('SEA');
    const noCodRegion = { ...sea, supportsCOD: false };
    const withCod = calculateBreakEvenPrice({ product, region: sea });
    const noCod = calculateBreakEvenPrice({ product, region: noCodRegion });
    expect(withCod).toBeGreaterThan(noCod);
    expect(withCod / noCod).toBeCloseTo(1 / (1 - sea.codRejectRate), 2);

    const result = computeUnitEconomics({ product, region: sea, sellingPrice: 15 });
    const line = result.lines.find((l) => l.key === 'codReject');
    expect(line).toBeTruthy();
    expect(line!.amount).toBeCloseTo(
      15 * sea.codRejectRate * (1 - sea.platformFeeRate - sea.returnRate),
      1,
    );
    // 在含 COD 拒收的保本价上，结算口径贡献应为 0
    const atBreakEven = computeUnitEconomics({ product, region: sea, sellingPrice: withCod });
    expect(Math.abs(atBreakEven.settledGrossProfit)).toBeLessThan(0.05);

    // 非 COD 市场（英国）不出现这条成本
    const ukResult = computeUnitEconomics({ product, region: uk, sellingPrice: 30 });
    expect(ukResult.lines.some((l) => l.key === 'codReject')).toBe(false);
  });

  it('新手建议价：东南亚便宜品可盈利、贵货不硬推；开局初始库存按可盈利价上架', () => {
    const sea = getRegionConfig('SEA');
    for (const id of ['prod_stanup_cup', 'prod_novelty_snacks', 'prod_resistance_bands']) {
      const p = getProduct(id)!;
      const s = suggestProfitableSellingPrice(p, 'SEA', 5);
      expect(s.viable, id).toBe(true);
      expect(s.price, id).toBeGreaterThanOrEqual(s.breakEvenPrice);
      const econ = computeUnitEconomics({ product: p, region: sea, sellingPrice: s.price });
      expect(econ.settledGrossProfit, id).toBeGreaterThan(0);
    }
    const phone = getProduct('prod_dysoon')!;
    const phoneSuggestion = suggestProfitableSellingPrice(phone, 'SEA', 5);
    expect(phoneSuggestion.viable).toBe(false);
    expect(phoneSuggestion.price).toBe(calculateSellPrice(phone, 'SEA', 5));
    expect(phoneSuggestion.price).toBeLessThan(phoneSuggestion.breakEvenPrice);

    const initial = generateInitialState({ identityId: 'entrepreneur', difficultyId: 'easy', region: 'SEA' });
    for (const item of initial.inventory) {
      expect(item.sellingPrice, item.productId).toBeDefined();
      const product = getProduct(item.productId)!;
      const econ = computeUnitEconomics({
        product,
        region: sea,
        sellingPrice: item.sellingPrice!,
        unitCost: item.unitCost,
      });
      expect(econ.settledGrossProfit, `${item.productId} @ ${item.sellingPrice}`).toBeGreaterThan(0);
    }
  });

  it('SEA 尾程运费最低 $2：当地建议价下，便宜品能赚钱、贵重品仍被标亏', () => {
    const sea = getRegionConfig('SEA');
    for (const id of ['prod_stanup_cup', 'prod_decompression_toy', 'prod_novelty_snacks', 'prod_boba_kit']) {
      const p = getProduct(id)!;
      const price = calculateSellPrice(p, 'SEA', 5);
      const result = computeUnitEconomics({ product: p, region: sea, sellingPrice: price });
      expect(result.settledGrossProfit, `${id} @ ${price}`).toBeGreaterThan(0);
    }
    const phone = getProduct('prod_dysoon')!;
    expect(
      computeUnitEconomics({ product: phone, region: sea, sellingPrice: calculateSellPrice(phone, 'SEA', 5) })
        .settledGrossProfit,
    ).toBeLessThan(0);
    // UK 维持原来的 $5.99 最低收费
    const ukShipping = computeUnitEconomics({ product: getProduct('prod_decompression_toy')!, region: uk, sellingPrice: 25 });
    expect(ukShipping.lines.find((l) => l.key === 'shipping')?.amount).toBe(5.99);
  });
});
