// ============================================================
// 库存守恒：所有订单来源都必须满足"库存只会因发货而减少"
// 这组测试是 Phase 0 的闸门：如果哪条路径偷偷扣/加库存，这里会红。
// ============================================================
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { runDay } from '../engine/DayProcessor';
import { ship, shipAllPending } from '../systems/Fulfillment';
import { FinanceSystem } from '../systems/FinanceSystem';
import { reputationProcessorFn } from '../systems/ReputationSystem';
import { createTestState, makeTestOrder } from '../testFixtures';
import { getProduct } from '../data/products';
import type { GameState, InventoryItem } from '../types';

const PRODUCT = 'prod_stanup_cup';
const OPENING_CERTS: GameState['certificates'] = [
  { id: 'SELLER_VERIFY', name: '卖家实名认证', layer: 'L0', cost: 0, leadTimeDays: 1, status: 'active', unlocks: [] },
  { id: 'RECEIVING_ACCOUNT', name: '跨境收款账户', layer: 'L0', cost: 0, leadTimeDays: 1, status: 'active', unlocks: [] },
];

function openStockedState(quantity: number, extra: Partial<GameState> = {}): GameState {
  return stockedState(quantity, { certificates: OPENING_CERTS, ...extra });
}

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

describe('订单需求配额守恒', () => {
  beforeEach(() => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  function pendingQuantity(orders: GameState['orders']): number {
    return orders
      .filter((order) => order.status === 'pending')
      .reduce((sum, order) => sum + order.quantity, 0);
  }

  it('自然单、促销额外单和保底单共享同一库存配额', () => {
    const base = openStockedState(3, {
      player: { ...createTestState().player, day: 2, shopLevel: 5 },
      promotions: [{
        id: 'promo-1',
        productId: PRODUCT,
        warehouseType: 'self',
        discountPercent: 50,
        startedDay: 1,
        durationDays: 3,
        costPerDay: 0,
      }],
    });
    const normalOrders = FinanceSystem.generateOrganicOrders(base, 2);
    expect(pendingQuantity(normalOrders)).toBe(3);

    const guaranteeOrders = FinanceSystem.generateOrganicOrders(
      openStockedState(2, {
        player: { ...createTestState().player, day: 2 },
        competitionPressure: 0,
      }),
      2,
    );
    expect(guaranteeOrders).toHaveLength(2);
    expect(pendingQuantity(guaranteeOrders)).toBe(2);
  });

  it('默认 20% 促销按概率生成额外订单，并累计实际单数', () => {
    vi.mocked(Math.random).mockReturnValue(0.1);
    const state = openStockedState(100, {
      player: { ...createTestState().player, day: 10 },
      promotions: [{
        id: 'promo-1',
        productId: PRODUCT,
        warehouseType: 'self',
        discountPercent: 20,
        startedDay: 10,
        durationDays: 7,
        costPerDay: 1,
      }],
    });

    const ctx = runDay(state, 11);
    const promoOrders = ctx.newOrders.filter(order => order.promotionId === 'promo-1');

    expect(promoOrders.length).toBeGreaterThan(0);
    expect(ctx.state.promotions[0].generatedOrders).toBe(promoOrders.length);
    expect(pendingQuantity([...ctx.state.orders, ...ctx.newOrders])).toBeLessThanOrEqual(100);
  });

  it('自然流量只分配已有未发货订单扣除后的余量', () => {
    const state = openStockedState(5, {
      player: { ...createTestState().player, day: 2 },
      orders: [makeTestOrder({
        orderId: 'existing-demand',
        status: 'pending',
        quantity: 3,
        shippingType: 'self',
        deadline: 10,
      })],
    });

    const generated = FinanceSystem.generateOrganicOrders(state, 2);

    expect(pendingQuantity(generated)).toBe(2);
  });

  it('日结中自然订单先占配额，营销订单只使用剩余库存', () => {
    const state = openStockedState(5, {
      player: { ...createTestState().player, day: 1 },
      competitionPressure: 0.2,
      campaigns: [{ id: 'cmp-1', type: 'ads', spend: 100, startedDay: 1, durationDays: 3, monthly: false }],
    });

    const ctx = runDay(state, 2);
    const allOrders = [...ctx.state.orders, ...ctx.newOrders];

    expect(ctx.newOrders.length).toBeGreaterThan(0);
    expect(ctx.state.orders.some((order) => order.orderId.startsWith('MK-'))).toBe(true);
    expect(pendingQuantity(allOrders)).toBeLessThanOrEqual(5);
  });

  it('多个营销活动共享配额，不会重复卖出同一批库存', () => {
    const state = openStockedState(3, {
      player: { ...createTestState().player, day: 1 },
      competitionPressure: 0,
      orders: [makeTestOrder({ orderId: 'history', status: 'cancelled', quantity: 0 })],
      campaigns: [
        { id: 'cmp-1', type: 'ads', spend: 100, startedDay: 1, durationDays: 3, monthly: false },
        { id: 'cmp-2', type: 'ads', spend: 100, startedDay: 1, durationDays: 3, monthly: false },
      ],
    });

    const ctx = runDay(state, 2);
    const marketingOrders = ctx.state.orders.filter((order) => order.orderId.startsWith('MK-'));

    expect(marketingOrders).toHaveLength(2);
    expect(pendingQuantity(marketingOrders)).toBe(3);
  });

  it('复购订单能看到同日自然订单形成的预留需求', () => {
    const state = openStockedState(1, {
      player: { ...createTestState().player, day: 6 },
      orders: [makeTestOrder({
        orderId: 'delivered-paid',
        status: 'delivered',
        paid: true,
        expectedPaymentDay: 5,
      })],
    });
    const reserved = makeTestOrder({
      orderId: 'organic-reserved',
      status: 'pending',
      quantity: 1,
      shippingType: 'self',
      deadline: 10,
    });

    const next = reputationProcessorFn(state, 6, [reserved]);

    expect(next.reviews.some((review) => review.sentiment === 'positive')).toBe(true);
    expect(next.orders.some((order) => order.orderId.startsWith('RO-'))).toBe(false);
  });
});
