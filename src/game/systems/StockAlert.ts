// ============================================================
// 库存健康度：NowDo 横幅与每日预警的唯一判定口径
// ------------------------------------------------------------
// 两处提示过去各算各的阈值（且都写死 3 天），而 US 补货要 5–10 天，
// 等预警亮起再下单必然断货。这里把"能不能发货"和"还撑不撑得到到货"
// 收敛成一个函数，UI 只负责呈现。
// ============================================================
import type { GameState } from '../types';
import { resolveShipmentInventory } from './Fulfillment';
import { getProduct } from '../data/products';

export interface StockAlert {
  pendingCount: number;
  /** 现在就能发出的订单数 */
  shippableCount: number;
  /** 因缺货或已超期而发不出的订单数 */
  blockedCount: number;
  /** 已上架且扣除待发货订单占用后的可售库存。 */
  listedStock: number;
  /** 可售库存还能撑几天 */
  daysOfStock: number;
  /** 在售商品里最长的补货周期（天） */
  leadTimeDays: number;
  /** 撑不过补货周期：现在下单才会刚好接上 */
  lowStock: boolean;
  outOfStock: boolean;
}

export function analyzeStock(state: Pick<GameState, 'player' | 'orders' | 'inventory'>): StockAlert {
  const day = state.player.day;
  const pending = state.orders.filter((o) => o.status === 'pending');
  // 按 pending 顺序在库存副本上逐单模拟发货，避免同一 SKU 被多个订单重复占用。
  const remainingInventory = state.inventory.map((item) => ({ ...item }));
  const shippableCount = pending.reduce((count, order) => {
    const item = resolveShipmentInventory(remainingInventory, order, day);
    if (!item) return count;
    item.quantity -= order.quantity;
    return count + 1;
  }, 0);

  const listed = state.inventory.filter((i) => (i.isListed ?? false) && i.quantity > 0);
  const listedStock = remainingInventory
    .filter((i) => (i.isListed ?? false) && i.quantity > 0)
    .reduce((sum, i) => sum + i.quantity, 0);

  const recentOrders = state.orders.filter((o) => o.createdAt >= day - 7).length;
  const avgDailyOrders = Math.max(1, Math.round(recentOrders / 7));
  const daysOfStock = Math.round(listedStock / avgDailyOrders);

  // 取在售商品里最长的补货周期：宁可早提醒，也不要提醒了也来不及
  const region = state.player.currentRegion;
  const leadTimeDays = listed.reduce((max, i) => {
    return Math.max(max, getProduct(i.productId)?.sourcingLeadTime[region] ?? 0);
  }, 0);

  return {
    pendingCount: pending.length,
    shippableCount,
    blockedCount: pending.length - shippableCount,
    listedStock,
    daysOfStock,
    leadTimeDays,
    lowStock: listedStock > 0 && daysOfStock <= leadTimeDays,
    outOfStock: listedStock === 0 && state.inventory.length > 0,
  };
}
