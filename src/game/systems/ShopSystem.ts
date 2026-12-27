// ============================================================
// 店铺系统：升级判定与施加（纯函数，便于测试与扩展）
// ============================================================
import type { GameState, PlayerState } from '../types';
import { getLevelUpRequirement } from '../engine/formulas';
import { addCash } from '../engine/cash';

export interface LevelRequirement {
  revenueRequired: number;
  ordersRequired: number;
  goldCost: number;
}

export const MAX_SHOP_LEVEL = 10;

export function getUpgradeRequirement(shopLevel: number): LevelRequirement {
  return getLevelUpRequirement(shopLevel);
}

/** 本等级周期内已新增的营收 / 订单（老存档缺基线时按 0 处理） */
export function getLevelProgress(player: PlayerState): { revenue: number; orders: number } {
  return {
    revenue: Math.max(0, player.totalRevenue - (player.levelStartRevenue ?? 0)),
    orders: Math.max(0, player.totalOrdersCompleted - (player.levelStartOrders ?? 0)),
  };
}

/** 是否满足升级条件（等级未满 + 本等级新增营收/订单 + 金币达标） */
export function canUpgrade(player: PlayerState, req: LevelRequirement): boolean {
  const progress = getLevelProgress(player);
  return (
    player.shopLevel < MAX_SHOP_LEVEL &&
    progress.revenue >= req.revenueRequired &&
    progress.orders >= req.ordersRequired &&
    player.gold >= req.goldCost
  );
}

/** 施加升级：等级 +1、扣金币、重置本等级进度基线；条件不满足则原样返回 */
export function applyUpgrade(state: GameState): GameState {
  const req = getUpgradeRequirement(state.player.shopLevel);
  if (!canUpgrade(state.player, req)) return state;

  const upgraded: GameState = {
    ...state,
    player: {
      ...state.player,
      shopLevel: state.player.shopLevel + 1,
      levelStartRevenue: state.player.totalRevenue,
      levelStartOrders: state.player.totalOrdersCompleted,
    },
  };
  return addCash(upgraded, -req.goldCost, 'upgrade', { label: `升级 Lv.${state.player.shopLevel + 1}` });
}
