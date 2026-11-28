// ============================================================
// 估值口径（净资产 / 库存价值）
// ------------------------------------------------------------
// 之前 Dashboard、StageReport、StoryDirector、balance.sim 各写一份净资产，
// 口径还不完全一致。这里收敛成一处，UI 与报告都从这里取。
// 口径：净资产 = 现金 + 库存（按可变现价：售价 ?? 基准价）- 待还贷款
// ============================================================
import type { GameState } from '../types';
import { getProduct } from '../data/products';
import { round2 } from './cash';

/** 库存可变现价值（售价优先，未定价用基准价） */
export function computeInventoryValue(inventory: GameState['inventory']): number {
  const value = inventory.reduce((sum, item) => {
    const product = getProduct(item.productId);
    const unitPrice = item.sellingPrice ?? product?.basePrice ?? 0;
    return sum + unitPrice * item.quantity;
  }, 0);
  return round2(value);
}

/** 库存成本价值（采购价口径，用于"压了多少钱"这类说法） */
export function computeInventoryCost(inventory: GameState['inventory']): number {
  const value = inventory.reduce((sum, item) => {
    const product = getProduct(item.productId);
    return sum + (product?.cost ?? 0) * item.quantity;
  }, 0);
  return round2(value);
}

/** 待还贷款合计 */
export function computeDebt(loans: GameState['loans']): number {
  return round2(loans.reduce((sum, loan) => sum + loan.repayAmount, 0));
}

/** 净资产（与通关判定口径一致） */
export function computeNetWorth(state: Pick<GameState, 'player' | 'inventory' | 'loans'>): number {
  return round2(state.player.gold + computeInventoryValue(state.inventory) - computeDebt(state.loans));
}
