// ============================================================
// 库存健康度判定（Round 11 P0 的回归闸门）
// 断言的是两条曾经出错三轮的设计规则：
//  1. 预警阈值跟随补货周期，而不是写死 3 天
//  2. "去发货"只在真发得出去时才提示，否则引导去补货
// ============================================================
import { describe, it, expect } from 'vitest';
import { analyzeStock } from '../systems/StockAlert';
import { createTestState } from '../testFixtures';
import type { GameState, InventoryItem, Order, RegionId } from '../types';

const PRODUCT = 'prod_stanup_cup';

function order(overrides: Partial<Order> = {}): Order {
  return {
    orderId: `O-${Math.random().toString(36).slice(2, 8)}`,
    productId: PRODUCT,
    productName: '保温杯',
    quantity: 1,
    unitPrice: 30,
    totalAmount: 30,
    shippingCost: 2,
    platformFeeRate: 0.05,
    status: 'pending',
    shippingType: 'self',
    region: 'US',
    createdAt: 10,
    deadline: 30,
    isCOD: false,
    expectedPaymentDay: 30,
    ...overrides,
  };
}

function state(
  opts: {
    region: RegionId;
    day?: number;
    stock?: number;
    inventory?: InventoryItem[];
    orders?: Order[];
  },
): GameState {
  const inventory: InventoryItem[] =
    opts.inventory ??
    (opts.stock === undefined
      ? []
      : [
          {
            productId: PRODUCT,
            quantity: opts.stock,
            inboundQuantity: 0,
            warehouseType: 'self',
            isListed: true,
          },
        ]);
  return createTestState({
    player: { ...createTestState().player, currentRegion: opts.region, day: opts.day ?? 10 },
    inventory,
    orders: opts.orders ?? [],
  });
}

describe('analyzeStock · 预警阈值跟随补货周期', () => {
  // 同一批货、同一消耗速度，只因区域补货周期不同而得出不同结论
  it('SEA 补货 3 天：够撑 4 天就不预警', () => {
    const stock = analyzeStock(state({ region: 'SEA', stock: 40, day: 10 }));
    // 无近期订单时日均按 1 兜底 → 40 件撑 40 天
    expect(stock.daysOfStock).toBeGreaterThanOrEqual(4);
    expect(stock.lowStock).toBe(false);
  });

  it('US 补货要 6–10 天：撑 4 天必须预警（旧的写死 3 天会漏报）', () => {
    // 近 7 天 70 单 → 日均 10；库存 40 → 只够 4 天
    const orders = Array.from({ length: 70 }, () => order({ status: 'shipped', createdAt: 5 }));
    const stock = analyzeStock(state({ region: 'US', stock: 40, orders, day: 10 }));

    expect(stock.daysOfStock).toBe(4);
    expect(stock.leadTimeDays).toBeGreaterThanOrEqual(6);
    expect(stock.lowStock).toBe(true);
  });

  it('覆盖天数扣除待发货订单占用，不把已承诺的库存当成可售', () => {
    const orders = [
      ...Array.from({ length: 70 }, () => order({ status: 'shipped', createdAt: 5 })),
      order({ status: 'pending', quantity: 20, createdAt: 10 }),
    ];
    const stock = analyzeStock(state({ region: 'US', stock: 40, orders, day: 10 }));
    expect(stock.daysOfStock).toBe(2);
    expect(stock.lowStock).toBe(true);
  });

  it('SEA 同样撑 4 天：补货 3 天能接上，不预警', () => {
    const orders = Array.from({ length: 70 }, () => order({ region: 'SEA', status: 'shipped', createdAt: 5 }));
    const stock = analyzeStock(state({ region: 'SEA', stock: 40, orders, day: 10 }));

    expect(stock.daysOfStock).toBe(4);
    expect(stock.leadTimeDays).toBeLessThanOrEqual(4);
    expect(stock.lowStock).toBe(false);
  });
});

describe('analyzeStock · 发货分流', () => {
  it('库存充足时全部订单可发货，不会把玩家踢去补货', () => {
    const stock = analyzeStock(state({ region: 'US', stock: 50, orders: [order(), order(), order()] }));
    expect(stock.pendingCount).toBe(3);
    expect(stock.shippableCount).toBe(3);
    expect(stock.blockedCount).toBe(0);
  });

  it('断货时 pending>0 但 shippable=0：这是旧版误报"去发货"的场景', () => {
    const stock = analyzeStock(state({ region: 'US', stock: 0, orders: [order(), order()] }));
    expect(stock.pendingCount).toBe(2);
    expect(stock.shippableCount).toBe(0);
    expect(stock.blockedCount).toBe(2);
    expect(stock.outOfStock).toBe(true);
  });

  it('部分缺货时两者并存，供横幅同时说明', () => {
    const stock = analyzeStock(
      state({ region: 'US', stock: 1, orders: [order({ quantity: 1 }), order({ quantity: 5 })] }),
    );
    expect(stock.shippableCount).toBe(1);
    expect(stock.blockedCount).toBe(1);
  });

  it('同一 SKU 的库存逐单分配，不能重复计入多个 pending 订单', () => {
    const stock = analyzeStock(
      state({ region: 'US', stock: 5, orders: [order({ quantity: 2 }), order({ quantity: 2 }), order({ quantity: 2 })] }),
    );
    expect(stock.pendingCount).toBe(3);
    expect(stock.shippableCount).toBe(2);
    expect(stock.blockedCount).toBe(1);
  });

  it('逐单分配时指定仓不足可跨仓回退，并且只扣减实际使用的仓', () => {
    const inventory: InventoryItem[] = [
      { productId: PRODUCT, quantity: 1, inboundQuantity: 0, warehouseType: 'self', isListed: true },
      { productId: PRODUCT, quantity: 2, inboundQuantity: 0, warehouseType: 'overseas', isListed: true },
    ];
    const stock = analyzeStock(
      state({
        region: 'US',
        inventory,
        orders: [order({ quantity: 2 }), order({ quantity: 2 })],
      }),
    );
    expect(stock.shippableCount).toBe(1);
    expect(stock.blockedCount).toBe(1);
    // 预警模拟不能修改真实库存
    expect(inventory.map((i) => i.quantity)).toEqual([1, 2]);
  });

  it('超期订单一律算卡住，即使库存充足', () => {
    const stock = analyzeStock(state({ region: 'US', stock: 50, orders: [order({ deadline: 3 })], day: 10 }));
    expect(stock.shippableCount).toBe(0);
    expect(stock.blockedCount).toBe(1);
    expect(stock.outOfStock).toBe(false);
  });

  it('超期订单不占用库存，后续有效订单仍可发货', () => {
    const stock = analyzeStock(
      state({ region: 'US', stock: 1, orders: [order({ deadline: 3 }), order()] }),
    );
    expect(stock.pendingCount).toBe(2);
    expect(stock.shippableCount).toBe(1);
    expect(stock.blockedCount).toBe(1);
  });

  it('完全没铺货时不算断货（避免开局就喊狼来了）', () => {
    const stock = analyzeStock(state({ region: 'US', day: 10 }));
    expect(stock.outOfStock).toBe(false);
    expect(stock.lowStock).toBe(false);
  });
});
