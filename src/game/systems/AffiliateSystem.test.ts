import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AffiliateSystem } from './AffiliateSystem';
import { ship } from './Fulfillment';
import { getProduct } from '../data/products';
import { INFLUENCERS } from '../data/influencers';
import { createTestState, makeTestOrder } from '../testFixtures';
import type { GameState, Influencer, InventoryItem } from '../types';

const PRODUCT_ID = 'prod_stanup_cup';

function affiliateState(overrides: Partial<GameState> = {}): GameState {
  return createTestState({
    player: { ...createTestState().player, day: 12, shopLevel: 10 },
    inventory: [{
      productId: PRODUCT_ID,
      quantity: 1000,
      inboundQuantity: 0,
      warehouseType: 'self',
      isListed: true,
    } as InventoryItem],
    ...overrides,
  });
}

function influencer(id: string, overrides: Partial<Influencer> = {}): Influencer {
  return { ...INFLUENCERS[0], id, ...overrides };
}

function cooperate(state: GameState, creator: Influencer) {
  return AffiliateSystem.initiateCooperation(
    creator,
    getProduct(PRODUCT_ID)!,
    creator.baseCommission,
    state,
  );
}

describe('AffiliateSystem · 订单 ID', () => {
  beforeEach(() => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('同一天不同达人合作不会生成重复 ID', () => {
    const state = affiliateState();
    const first = cooperate(state, influencer('inf-first'));
    const second = cooperate(state, influencer('inf-second'));
    const ids = [...first.ordersGenerated, ...second.ordersGenerated].map((order) => order.orderId);

    expect(first.success).toBe(true);
    expect(second.success).toBe(true);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('单次合作跨批次以及旧存档同前缀冲突时仍保持 ID 唯一', () => {
    const creator = influencer('inf-macro', {
      baseOrderVolume: 800,
      recentPerformance: 1,
    });
    const existingId = `AFF-12-${creator.id}-0`;
    const state = affiliateState({
      orders: [makeTestOrder({ orderId: existingId, status: 'pending' })],
    });

    const result = cooperate(state, creator);

    expect(result.ordersGenerated.length).toBeGreaterThan(2);
    const ids = [...state.orders, ...result.ordersGenerated].map((order) => order.orderId);
    expect(new Set(ids).size).toBe(ids.length);
    expect(result.ordersGenerated[0].orderId).not.toBe(existingId);
  });

  it('发货一张合作订单只更新该订单并扣除对应库存', () => {
    const state = affiliateState();
    const first = cooperate(state, influencer('inf-first'));
    const second = cooperate(state, influencer('inf-second'));
    const combined = { ...state, orders: [...first.ordersGenerated, ...second.ordersGenerated] };
    const target = combined.orders[0];

    const result = ship(combined, target.orderId, state.player.day);

    expect(result.success).toBe(true);
    expect(result.state.orders.filter((order) => order.status === 'shipped')).toHaveLength(1);
    expect(result.state.orders.find((order) => order.orderId === target.orderId)?.status).toBe('shipped');
    expect(result.state.inventory[0].quantity).toBe(1000 - target.quantity);
  });

  it('北美合作只占用海外仓可售库存', () => {
    const state = affiliateState({
      player: { ...createTestState().player, day: 12, shopLevel: 10, currentRegion: 'US' },
      inventory: [
        { productId: PRODUCT_ID, quantity: 100, inboundQuantity: 0, warehouseType: 'self', isListed: true },
        { productId: PRODUCT_ID, quantity: 3, inboundQuantity: 0, warehouseType: 'overseas', isListed: true },
      ],
    });

    const result = cooperate(state, influencer('inf-us'));

    expect(result.success).toBe(true);
    expect(result.ordersGenerated.reduce((sum, order) => sum + order.quantity, 0)).toBe(3);
    expect(result.ordersGenerated.every((order) => order.shippingType === 'overseas')).toBe(true);
  });
});
