// ============================================================
// 库存查询系统：可售量的唯一计算口径（ADR-1）
// ------------------------------------------------------------
// 约定：库存只在"发货"时扣减；未发货订单只形成"需求占用"，
// 因此可售量 = 在库数量 − 该商品未发货订单件数。
// 所有"能不能下单/能不能发货"的判断都必须走这里，避免各系统各算一套。
// ============================================================
import type { GameState, InventoryItem, WarehouseType } from '../types';

/** 同商品同仓库的库存行 */
export function findInventory(
  inventory: InventoryItem[],
  productId: string,
  warehouseType?: WarehouseType,
): InventoryItem | undefined {
  if (warehouseType) {
    return inventory.find((i) => i.productId === productId && i.warehouseType === warehouseType);
  }
  return inventory.find((i) => i.productId === productId);
}

/** 指定商品（可按仓库过滤）里仍未发货的订单件数 */
export function pendingDemand(state: GameState, productId: string, warehouseType?: WarehouseType): number {
  return state.orders
    .filter(
      (o) =>
        o.status === 'pending' &&
        o.productId === productId &&
        (!warehouseType || o.shippingType === warehouseType),
    )
    .reduce((sum, o) => sum + o.quantity, 0);
}

/** 可售余量：在库 − 未发货需求（不小于 0） */
export function availableQty(state: GameState, productId: string, warehouseType?: WarehouseType): number {
  const item = findInventory(state.inventory, productId, warehouseType);
  if (!item) return 0;
  return Math.max(0, item.quantity - pendingDemand(state, productId, warehouseType ?? item.warehouseType));
}

/** 是否还有可售余量（用于自然流量/达人接单前的判断） */
export function hasSellableStock(state: GameState, productId?: string): boolean {
  return state.inventory.some(
    (i) =>
      (i.isListed ?? false) &&
      i.quantity > 0 &&
      (productId === undefined || i.productId === productId) &&
      availableQty(state, i.productId, i.warehouseType) > 0,
  );
}

/** 全店在库件数（不含在途） */
export function totalStock(inventory: InventoryItem[]): number {
  return inventory.reduce((sum, i) => sum + i.quantity, 0);
}
