import { describe, it, expect } from 'vitest';
import {
  getLevelUpRequirement,
  calculateDailyOperatingCost,
  calculatePlatformFee,
} from './formulas';

describe('formulas', () => {
  it('getLevelUpRequirement：Lv1-2 营收、订单与金币线性增长', () => {
    const r1 = getLevelUpRequirement(1);
    const r2 = getLevelUpRequirement(2);
    expect(r2.revenueRequired).toBe(r1.revenueRequired * 2);
    expect(r2.ordersRequired).toBe(r1.ordersRequired * 2);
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

  it('calculatePlatformFee：按费率计算并四舍五入', () => {
    expect(calculatePlatformFee(100, 'SEA')).toBe(5); // SEA 5%
  });
});
