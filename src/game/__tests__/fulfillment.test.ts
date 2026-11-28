import { describe, expect, it } from 'vitest';
import { canShip, ship } from '../systems/Fulfillment';
import { createTestState, makeTestOrder } from '../testFixtures';
import type { GameState, InventoryItem, Order, WarehouseType } from '../types';

const PRODUCT = 'prod_stanup_cup';

function item(warehouseType: WarehouseType, quantity: number): InventoryItem {
  return { productId: PRODUCT, quantity, inboundQuantity: 0, warehouseType, isListed: true };
}

function pendingOrder(overrides: Partial<Order> = {}): Order {
  return makeTestOrder({
    orderId: 'O-1',
    status: 'pending',
    quantity: 2,
    shippingType: 'self',
    deadline: 30,
    ...overrides,
  });
}

function stockedState(inventory: InventoryItem[], order = pendingOrder()): GameState {
  return createTestState({ inventory, orders: [order] });
}

describe('Fulfillment · 仓库库存回退', () => {
  it('指定仓无记录时 canShip 与 ship 都回退到其他仓，并只扣该仓库存', () => {
    const original = stockedState([item('overseas', 3)]);
    expect(canShip(original, original.orders[0], 10)).toBe(true);

    const result = ship(original, original.orders[0].orderId, 10);
    expect(result.success).toBe(true);
    expect(result.state.inventory[0].quantity).toBe(1);
    expect(result.state.orders[0].status).toBe('shipped');
    expect(original.inventory[0].quantity).toBe(3);
    expect(original.orders[0].status).toBe('pending');
  });

  it('指定仓有记录但不足时，canShip 与 ship 都继续寻找其他仓足够库存', () => {
    const original = stockedState([item('self', 1), item('overseas', 3)]);
    expect(canShip(original, original.orders[0], 10)).toBe(true);

    const result = ship(original, original.orders[0].orderId, 10);
    expect(result.success).toBe(true);
    expect(result.state.inventory.map((i) => i.quantity)).toEqual([1, 1]);
  });

  it('指定仓足够时优先扣指定仓，不占用其他仓', () => {
    const original = stockedState([item('self', 2), item('overseas', 3)]);
    expect(canShip(original, original.orders[0], 10)).toBe(true);

    const result = ship(original, original.orders[0].orderId, 10);
    expect(result.success).toBe(true);
    expect(result.state.inventory.map((i) => i.quantity)).toEqual([0, 3]);
  });

  it('其他仓也不足时失败，不能把多个仓的零散库存拼成一单', () => {
    const original = stockedState([item('self', 1), item('overseas', 1)]);
    expect(canShip(original, original.orders[0], 10)).toBe(false);
    expect(ship(original, original.orders[0].orderId, 10).success).toBe(false);
  });

  it('超期订单即使其他仓有足够库存也不可发货', () => {
    const order = pendingOrder({ deadline: 5 });
    const original = stockedState([item('overseas', 3)], order);
    expect(canShip(original, order, 6)).toBe(false);
    expect(ship(original, order.orderId, 6).success).toBe(false);
  });
});
