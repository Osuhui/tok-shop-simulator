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
    expect(health.text).toContain('保本价');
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
});
