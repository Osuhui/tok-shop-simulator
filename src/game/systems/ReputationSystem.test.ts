// ============================================================
// 声誉回暖通道：无新差评的日子每天 +1，直到回到 50
// ============================================================
import { describe, it, expect } from 'vitest';
import { reputationProcessorFn } from './ReputationSystem';
import { createTestState } from '../testFixtures';

describe('声誉回暖', () => {
  it('没有新评价且声誉低于 50：每天 +1', () => {
    const s = createTestState({ player: { ...createTestState().player, reputation: 30 } });
    const next = reputationProcessorFn(s, 10);
    expect(next.player.reputation).toBe(31);
  });

  it('声誉达到 50 后不再自动上涨', () => {
    const at50 = createTestState({ player: { ...createTestState().player, reputation: 50 } });
    expect(reputationProcessorFn(at50, 10)).toBe(at50);
    const high = createTestState({ player: { ...createTestState().player, reputation: 70 } });
    expect(reputationProcessorFn(high, 10)).toBe(high);
  });

  it('当天出现新差评时不回暖（只结算差评扣分）', () => {
    // 遍历天数寻找产生差评的一天，验证当天不会额外 +1
    let found = false;
    for (let day = 1; day <= 400 && !found; day++) {
      const st = createTestState({
        player: { ...createTestState().player, reputation: 30 },
        orders: [{
          orderId: 'O1',
          productId: 'prod_stanup_cup',
          productName: '杯',
          quantity: 1,
          unitPrice: 10,
          totalAmount: 10,
          shippingCost: 1,
          platformFeeRate: 0.05,
          status: 'delivered',
          paid: true,
          shippingType: 'self',
          region: 'UK',
          createdAt: day - 1,
          deadline: day - 1,
          isCOD: false,
          expectedPaymentDay: day + 3,
        }],
      });
      const out = reputationProcessorFn(st, day);
      const review = out.reviews[out.reviews.length - 1];
      if (review.sentiment === 'negative') {
        found = true;
        expect(out.player.reputation).toBe(27); // 30 - 3，无回暖
      }
    }
    expect(found).toBe(true);
  });
});
