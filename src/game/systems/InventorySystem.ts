// ============================================================
// 库存查询系统：可售量的唯一计算口径（ADR-1）
// ------------------------------------------------------------
// 约定：库存只在"发货"时扣减；未发货订单只形成"需求占用"，
// 因此可售量 = 在库数量 − 该商品未发货订单件数。
// 所有"能不能下单/能不能发货"的判断都必须走这里，避免各系统各算一套。
// ============================================================
import type { GameState, InventoryItem, Order, WarehouseType } from '../types';

/** 库存索引键：productId:warehouseType */
type InventoryKey = string;

/** 订单索引键：status:productId */
type OrderKey = string;

/** 创建库存索引键 */
function inventoryKey(productId: string, warehouseType: WarehouseType): InventoryKey {
  return `${productId}:${warehouseType}`;
}

/** 创建订单索引键 */
function orderKey(status: Order['status'], productId: string): OrderKey {
  return `${status}:${productId}`;
}

/** 构建库存索引（Map<key, InventoryItem>） */
export function buildInventoryIndex(inventory: InventoryItem[]): Map<InventoryKey, InventoryItem> {
  const index = new Map<InventoryKey, InventoryItem>();
  for (const item of inventory) {
    index.set(inventoryKey(item.productId, item.warehouseType), item);
  }
  return index;
}

/** 构建订单索引（Map<key, Order[]>） */
export function buildOrderIndex(orders: Order[]): Map<OrderKey, Order[]> {
  const index = new Map<OrderKey, Order[]>();
  for (const order of orders) {
    const key = orderKey(order.status, order.productId);
    const existing = index.get(key);
    if (existing) {
      existing.push(order);
    } else {
      index.set(key, [order]);
    }
  }
  return index;
}

/** 缓存的索引（弱引用，随 state 容器回收；只需要 orders 字段即可复用） */
const inventoryIndexCache = new WeakMap<object, Map<InventoryKey, InventoryItem>>();
const orderIndexCache = new WeakMap<object, Map<OrderKey, Order[]>>();

/** 获取或构建库存索引 */
function getInventoryIndex(state: Pick<GameState, 'inventory'>): Map<InventoryKey, InventoryItem> {
  let index = inventoryIndexCache.get(state);
  if (!index) {
    index = buildInventoryIndex(state.inventory);
    inventoryIndexCache.set(state, index);
  }
  return index;
}

/** 获取或构建订单索引 */
function getOrderIndex(state: Pick<GameState, 'orders'>): Map<OrderKey, Order[]> {
  let index = orderIndexCache.get(state);
  if (!index) {
    index = buildOrderIndex(state.orders);
    orderIndexCache.set(state, index);
  }
  return index;
}

/** 同商品同仓库的库存行（使用索引优化） */
export function findInventory(
  inventory: InventoryItem[],
  productId: string,
  warehouseType?: WarehouseType,
): InventoryItem | undefined {
  if (warehouseType) {
    // 使用索引查找（如果有state上下文）
    return inventory.find((i) => i.productId === productId && i.warehouseType === warehouseType);
  }
  return inventory.find((i) => i.productId === productId);
}

/** 同商品同仓库的库存行（带state索引优化） */
export function findInventoryWithIndex(
  state: Pick<GameState, 'inventory'>,
  productId: string,
  warehouseType?: WarehouseType,
): InventoryItem | undefined {
  if (warehouseType) {
    const index = getInventoryIndex(state);
    return index.get(inventoryKey(productId, warehouseType));
  }
  // 没有指定warehouseType，需要遍历
  return state.inventory.find((i) => i.productId === productId);
}

/** 指定商品（可按仓库过滤）里仍未发货的订单件数（使用索引优化） */
export function pendingDemand(state: Pick<GameState, 'orders'>, productId: string, warehouseType?: WarehouseType): number {
  const orderIndex = getOrderIndex(state);
  const pendingOrders = orderIndex.get(orderKey('pending', productId)) ?? [];
  
  return pendingOrders
    .filter((o) => !warehouseType || o.shippingType === warehouseType)
    .reduce((sum, o) => sum + o.quantity, 0);
}

/** 可售余量：在库 − 未发货需求（不小于 0）（使用索引优化） */
export function availableQty(state: Pick<GameState, 'inventory' | 'orders'>, productId: string, warehouseType?: WarehouseType): number {
  const item = findInventoryWithIndex(state, productId, warehouseType);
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

/** 构建本次订单生成的共享可售配额；额外订单用于尚未并入 state.orders 的预留需求。 */
export function buildAvailableStock(
  state: Pick<GameState, 'inventory' | 'orders'>,
  additionalPendingOrders: Order[] = [],
): Map<string, number> {
  const additionalDemand = new Map<string, number>();
  for (const order of additionalPendingOrders) {
    if (order.status !== 'pending') continue;
    const key = inventoryKey(order.productId, order.shippingType);
    additionalDemand.set(key, (additionalDemand.get(key) ?? 0) + order.quantity);
  }

  const stock = new Map<string, number>();
  for (const item of state.inventory) {
    const key = inventoryKey(item.productId, item.warehouseType);
    const reserved = pendingDemand(state, item.productId, item.warehouseType)
      + (additionalDemand.get(key) ?? 0);
    stock.set(key, Math.max(0, item.quantity - reserved));
  }
  return stock;
}

/** 从共享配额中预占指定数量，返回实际可分配数量。 */
export function reserveStock(
  stock: Map<string, number>,
  productId: string,
  warehouseType: WarehouseType,
  requestedQty: number,
): number {
  const key = inventoryKey(productId, warehouseType);
  const remaining = stock.get(key) ?? 0;
  const reserved = Math.min(Math.max(0, requestedQty), remaining);
  if (reserved > 0) stock.set(key, remaining - reserved);
  return reserved;
}
