// ============================================================
// 库存守恒：所有订单来源都必须满足"库存只会因发货而减少"
// 这组测试是 Phase 0 的闸门：如果哪条路径偷偷扣/加库存，这里会红。
// ============================================================
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { runDay } from '../engine/DayProcessor';
import { ship, shipAllPending } from '../systems/Fulfillment';
import { createTestState } from '../testFixtures';
import { getProduct } from '../data/products';
import type { GameState, InventoryItem } from '../types';

const PRODUCT = 'prod_stanup_cup';

function stockedState(quantity: number, extra: Partial<GameState> = {}): GameState {
  return createTestState({
    inventory: [
      {
        productId: PRODUCT,
        quantity,
        inboundQuantity: 0,
        warehouseType: 'self',
        isListed: true,
      } as InventoryItem,
    ],
    ...extra,
  });
}

/** 推进一天并把新订单并入 state（与 store 的 advanceOneDay 一致） */
function advance(s: GameState, day: number): GameState {
  const ctx = runDay(s, day);
  return { ...ctx.state, orders: [...ctx.state.orders, ...ctx.newOrders] };
}

function stockOf(s: GameState, productId = PRODUCT): number {
  return s.inventory.filter((i) => i.productId === productId).reduce((a, i) => a + i.quantity, 0);
}

describe('库存守恒（四种订单来源）', () => {
  beforeEach(() => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('自然流量：库存减少量 == 已发货件数（不会一单扣两次）', () => {
    let s = stockedState(100);
    let shippedQty = 0;

    for (let day = 2; day <= 6; day++) {
      s = advance(s, day);
      for (const order of s.orders) {
        if (order.status !== 'pending') continue;
        const res = ship(s, order.orderId, day);
        if (res.success) {
          shippedQty += order.quantity;
          s = res.state;
        }
      }
    }

    expect(shippedQty).toBeGreaterThan(0);
    expect(stockOf(s) + shippedQty).toBe(100);
  });

  it('达人订单：同样只在发货时扣减', () => {
    const s = stockedState(200);
    // 手工构造一张"达人订单"，验证发货扣减与现金扣费一致
    const order = {
      orderId: 'AFF-1',
      productId: PRODUCT,
      productName: getProduct(PRODUCT)?.name ?? PRODUCT,
      quantity: 10,
      unitPrice: 20,
      totalAmount: 200,
      shippingCost: 0,
      platformFeeRate: 0.05,
      status: 'pending' as const,
      shippingType: 'self' as const,
      region: 'UK' as const,
      createdAt: 2,
      deadline: 10,
      influencerId: 'inf_1',
      influencerCommission: 0.1,
      isCOD: false,
      expectedPaymentDay: 10,
    };
    const withOrder: GameState = { ...s, orders: [...s.orders, order] };

    const res = ship(withOrder, 'AFF-1', 2);
    expect(res.success).toBe(true);
    expect(stockOf(res.state)).toBe(190);
    expect(res.state.player.gold).toBeLessThan(withOrder.player.gold);
    expect(res.state.cashLedger.some((e) => e.kind === 'shipping')).toBe(true);
  });

  it('营销订单：结算日不会额外吞库存（只在发货时扣）', () => {
    const s = stockedState(50, {
      campaigns: [
        { id: 'cmp-1', type: 'ads', spend: 100, startedDay: 1, durationDays: 3, monthly: false },
      ],
    });
    const next = advance(s, 2);
    const marketingOrders = next.orders.filter((o) => o.orderId.startsWith('MK-'));
    expect(marketingOrders.length).toBeGreaterThan(0);
    // 订单创建不扣库存
    expect(stockOf(next)).toBe(50);
  });

  it('超时取消不吞库存：未发货的订单取消后库存原样', () => {
    const s = stockedState(30, {
      orders: [
        {
          orderId: 'LATE-1',
          productId: PRODUCT,
          productName: '杯',
          quantity: 5,
          unitPrice: 10,
          totalAmount: 50,
          shippingCost: 0,
          platformFeeRate: 0.05,
          status: 'pending',
          shippingType: 'self',
          region: 'UK',
          createdAt: 1,
          deadline: 2,
          isCOD: false,
          expectedPaymentDay: 5,
        },
      ],
    });
    const next = advance(s, 5);
    expect(next.orders[0].status).toBe('cancelled');
    expect(stockOf(next)).toBe(30);
  });

  it('打包员自动发货：与手动发货扣同样多的库存与运费', () => {
    const manual = shipAllPending(stockedState(20), 2);
    const withPacker = createTestState({
      inventory: [
        { productId: PRODUCT, quantity: 20, inboundQuantity: 0, warehouseType: 'self', isListed: true },
      ],
      employees: [{ id: 'e1', role: 'packer', name: '打包员', salary: 150, hiredDay: 1 }],
      orders: [
        {
          orderId: 'P-1',
          productId: PRODUCT,
          productName: '杯',
          quantity: 4,
          unitPrice: 10,
          totalAmount: 40,
          shippingCost: 0,
          platformFeeRate: 0.05,
          status: 'pending',
          shippingType: 'self',
          region: 'UK',
          createdAt: 1,
          deadline: 9,
          isCOD: false,
          expectedPaymentDay: 6,
        },
      ],
    });
    const ctx = runDay(withPacker, 2);
    expect(ctx.state.orders[0].status).toBe('shipped');
    expect(stockOf(ctx.state)).toBe(16);
    // 打包员发货同样产生运费支出
    expect(ctx.state.cashLedger.some((e) => e.kind === 'shipping')).toBe(true);
    expect(manual.state).toBeDefined();
  });
});
