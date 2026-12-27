import { describe, it, expect } from 'vitest';
import {
  getLevelUpRequirement,
  calculateDailyOperatingCost,
  calculateDailyFixedCost,
  calculatePlatformFee,
  calculatePriceDemandMultiplier,
  calculateRefundRate,
  marketReferencePrice,
} from './formulas';
import { createTestState } from '../testFixtures';
import { getProduct } from '../data/products';
import { getRegionConfig } from '../data/regions';

describe('formulas', () => {
  it('getLevelUpRequirement：每级新增营收/订单固定，升级金币随等级增长', () => {
    const r1 = getLevelUpRequirement(1);
    const r2 = getLevelUpRequirement(2);
    // 营收/订单是“本等级周期内新增量”，不随等级放大；否则挂机到高累计后会连点升级
    expect(r2.revenueRequired).toBe(r1.revenueRequired);
    expect(r2.ordersRequired).toBe(r1.ordersRequired);
    expect(r2.goldCost).toBe(r1.goldCost * 2);
  });

  it.each([
    [1, 300],
    [2, 600],
    [3, 900],
    [4, 1800],
    [5, 3000],
  ])('getLevelUpRequirement：Lv%i 升级金币为 %i', (level, goldCost) => {
    expect(getLevelUpRequirement(level).goldCost).toBe(goldCost);
  });

  it('calculateDailyOperatingCost：随等级递增（租金/人力吃掉毛利，P3-7 标定）', () => {
    expect(calculateDailyOperatingCost(1)).toBe(25);
    expect(calculateDailyOperatingCost(5)).toBe(85);
    expect(calculateDailyOperatingCost(10)).toBe(160);
    // 单调递增：规模越大固定开支越高
    expect(calculateDailyOperatingCost(6)).toBeGreaterThan(calculateDailyOperatingCost(5));
  });

  it('calculateDailyFixedCost 统一运营、薪资日均和海外仓仓储，并应用剧情倍率', () => {
    const state = createTestState({
      employees: [{ id: 'E1', role: 'cs', name: '客服', salary: 3000, hiredDay: 1 }],
      inventory: [{
        productId: 'prod_stanup_cup', quantity: 100, inboundQuantity: 0,
        warehouseType: 'overseas', storageFeePerDay: 0.05,
      }],
    });
    expect(calculateDailyFixedCost(state)).toBe(calculateDailyOperatingCost(1) + 100 + 5);
    expect(calculateDailyFixedCost(state, 2)).toBe(calculateDailyOperatingCost(1) * 2 + 100 + 5);
  });

  it('calculatePriceDemandMultiplier：默认价中性，涨价降需求、低价增需求且限制上下限', () => {
    const product = getProduct('prod_stanup_cup')!;
    const reference = marketReferencePrice(product, 'UK');
    expect(calculatePriceDemandMultiplier(product, 'UK', reference)).toBe(1);
    expect(calculatePriceDemandMultiplier(product, 'UK', reference * 1.5)).toBeLessThan(1);
    expect(calculatePriceDemandMultiplier(product, 'UK', reference * 0.5)).toBeGreaterThan(1);
    expect(calculatePriceDemandMultiplier(product, 'UK', 0.01)).toBe(1.6);
    expect(calculatePriceDemandMultiplier(product, 'UK', 10_000)).toBe(0.25);
    expect(calculatePriceDemandMultiplier(product, 'UK', 0)).toBe(0);
  });

  it('calculateRefundRate：客服最多降低 20% 退款率', () => {
    const region = getRegionConfig('UK');
    expect(calculateRefundRate(region, 0)).toBe(region.returnRate);
    expect(calculateRefundRate(region, 1)).toBeCloseTo(region.returnRate * 0.97);
    expect(calculateRefundRate(region, 100)).toBeCloseTo(region.returnRate * 0.8);
  });

  it('calculatePlatformFee：按费率计算并四舍五入', () => {
    expect(calculatePlatformFee(100, 'SEA')).toBe(5); // SEA 5%
  });
});
