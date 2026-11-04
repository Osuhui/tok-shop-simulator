// ============================================================
// 物流系统：超时判定与海外仓入库
// 发货动作本身已收敛到 systems/Fulfillment.ts（唯一入口）。
// ============================================================
import type { Order, InventoryItem, RegionId } from '../types';
import { round2 } from '../engine/cash';

export const LogisticsSystem = {
  /** 检查超时订单并计算罚款（只做判定，不扣钱——扣钱由 DayProcessor 经 addCash 记账） */
  checkOverdueOrders(
    orders: Order[],
    currentDay: number,
  ): { overdueOrders: Order[]; totalPenalty: number } {
    const overdueOrders = orders.filter((o) => o.status === 'pending' && currentDay > o.deadline);

    const totalPenalty = overdueOrders.reduce((sum, o) => {
      return sum + 50 + o.totalAmount * 0.05; // $50 基础罚款 + 订单金额的 5%
    }, 0);

    return { overdueOrders, totalPenalty: round2(totalPenalty) };
  },

  /** 海外仓批量入库 */
  bulkInbound(
    productId: string,
    quantity: number,
    inventory: InventoryItem[],
    region: RegionId,
    currentDay: number,
  ): InventoryItem[] {
    const existing = inventory.find((i) => i.productId === productId && i.warehouseType === 'overseas');

    if (existing) {
      return inventory.map((i) =>
        i.productId === productId && i.warehouseType === 'overseas'
          ? { ...i, quantity: i.quantity + quantity }
          : i,
      );
    }

    // 海外仓到货时间较长
    const arrivalDay = currentDay + (region === 'US' ? 10 : 7);
    return [
      ...inventory,
      {
        productId,
        quantity: 0,
        inboundQuantity: quantity,
        warehouseType: 'overseas',
        storageFeePerDay: region === 'US' ? 0.15 : 0.08,
        arrivalDay,
      },
    ];
  },
};
