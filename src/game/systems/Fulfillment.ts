// ============================================================
// 履约（发货）唯一入口
// ------------------------------------------------------------
// 手动发货、打包员自动发货、以及任何未来接入的自动化，都必须走这里，
// 以保证"扣库存 + 扣运费 + 改状态"三件事永远同时发生（P1-3 / P1-4）。
// ============================================================
import type { GameState, Order } from '../types';
import { calculateShippingCost } from '../engine/formulas';
import { addCash, round2 } from '../engine/cash';
import { getProduct } from '../data/products';
import { shippingMultiplier } from './CarriersSystem';
import { findInventory } from './InventorySystem';

export interface ShipResult {
  success: boolean;
  error?: string;
  shippingCost: number;
  state: GameState;
}

/** 发货：返回新状态（纯函数），失败时状态原样返回 */
export function ship(state: GameState, orderId: string, day: number): ShipResult {
  const order = state.orders.find((o) => o.orderId === orderId);
  if (!order) return { success: false, error: '订单不存在', shippingCost: 0, state };
  if (order.status !== 'pending') {
    return { success: false, error: `订单状态为 ${order.status}，不可发货`, shippingCost: 0, state };
  }
  if (day > order.deadline) {
    return {
      success: false,
      error: `订单 ${order.orderId} 已超过发货截止时间（Day ${order.deadline}）`,
      shippingCost: 0,
      state,
    };
  }

  const product = getProduct(order.productId);
  if (!product) return { success: false, error: '商品不存在', shippingCost: 0, state };

  // 按 (商品, 仓库) 精确匹配：同一商品可能同时存在自发货与海外仓两条库存
  const item =
    findInventory(state.inventory, order.productId, order.shippingType) ??
    findInventory(state.inventory, order.productId);
  if (!item) {
    return { success: false, error: `库存不足：需要 ${order.quantity} 件，当前库存 0 件`, shippingCost: 0, state };
  }
  if (item.quantity < order.quantity) {
    return {
      success: false,
      error: `库存不足：需要 ${order.quantity} 件，当前库存 ${item.quantity} 件`,
      shippingCost: 0,
      state,
    };
  }

  const base = calculateShippingCost(product, order.quantity, order.region);
  const shippingCost = round2(base * shippingMultiplier(state, day));

  let next: GameState = {
    ...state,
    inventory: state.inventory.map((i) =>
      i.productId === item.productId && i.warehouseType === item.warehouseType
        ? { ...i, quantity: Math.max(0, i.quantity - order.quantity) }
        : i,
    ),
    orders: state.orders.map((o) =>
      o.orderId === order.orderId ? { ...o, status: 'shipped' as const, shippingCost } : o,
    ),
  };
  next = addCash(next, -shippingCost, 'shipping', { label: order.orderId, day });

  return { success: true, shippingCost, state: next };
}

/** 批量发货（打包员）：逐单尝试，失败的订单保持 pending */
export function shipAllPending(state: GameState, day: number): { state: GameState; shipped: number; failed: number } {
  let next = state;
  let shipped = 0;
  let failed = 0;
  for (const order of state.orders) {
    if (order.status !== 'pending') continue;
    const res = ship(next, order.orderId, day);
    if (res.success) {
      next = res.state;
      shipped++;
    } else {
      failed++;
    }
  }
  return { state: next, shipped, failed };
}

/** 供 UI 展示：该订单当前是否可发货（不产生副作用） */
export function canShip(state: GameState, order: Order, day: number): boolean {
  if (order.status !== 'pending') return false;
  if (day > order.deadline) return false;
  const item = findInventory(state.inventory, order.productId, order.shippingType);
  return !!item && item.quantity >= order.quantity;
}
