// ============================================================
// 经营目标（按难度配置）——玩家一眼可见的"通关条件"
// ------------------------------------------------------------
// 标定方法（2026-11-04）：以无头模拟中"理性活跃玩家"的通关天数为基准，
// 期限取基准的 2.4–3.6 倍，给真人操作（会看面板、会犯错、不会每秒最优）
// 留出余量。基准见 src/game/__playtest.sim.test.ts 输出（tests/artifacts/）。
//   easy  基准 D41 → 期限 150
//   normal 基准 D50 → 期限 180
//   hard  基准 D100 → 期限 240
// 目标净值/等级维持原值，只收紧时间，避免把数字堆到不可读。
// ============================================================
import type { DifficultyId, GameGoal, RegionId } from '../types';

export const GOALS: Record<DifficultyId, GameGoal> = {
  easy: {
    day: 150,
    shopLevel: 6,
    netWorth: 12000,
    label: '稳健经营：第 150 天前做到 Lv.6、净资产 $12,000',
  },
  normal: {
    day: 180,
    shopLevel: 8,
    netWorth: 35000,
    label: '规模扩张：第 180 天前做到 Lv.8、净资产 $35,000',
  },
  hard: {
    day: 240,
    shopLevel: 10,
    netWorth: 90000,
    label: '跨境巨头：第 240 天前做到 Lv.10、净资产 $90,000',
  },
};

/**
 * 区域章节目标：同一难度在三个站点是三个课题，而不是同一张考卷。
 * - UK 保留原标定数字（无头标定矩阵以 UK/创业者为准，不得改动）；
 * - SEA 是新手章节：normal/hard 的等级与净值门槛更低，先把「选品定价」跑通；
 * - US 是大市场章节：normal/hard 的净值门槛更高，考现金流与规模。
 */
const REGION_GOAL_OVERRIDES: Partial<Record<RegionId, Partial<Record<DifficultyId, GameGoal>>>> = {
  SEA: {
    normal: {
      day: 180,
      shopLevel: 6,
      netWorth: 18000,
      label: '站稳低价市场：第 180 天前做到 Lv.6、净资产 $18,000',
    },
    hard: {
      day: 240,
      shopLevel: 8,
      netWorth: 40000,
      label: '低价市场突围：第 240 天前做到 Lv.8、净资产 $40,000',
    },
  },
  US: {
    normal: {
      day: 180,
      shopLevel: 8,
      netWorth: 40000,
      label: '规模经营：第 180 天前做到 Lv.8、净资产 $40,000',
    },
    hard: {
      day: 240,
      shopLevel: 10,
      netWorth: 100000,
      label: '北美规模化：第 240 天前做到 Lv.10、净资产 $100,000',
    },
  },
};

export function getGoalForConfig(difficultyId: DifficultyId, regionId?: string): GameGoal {
  const override = regionId ? REGION_GOAL_OVERRIDES[regionId as RegionId]?.[difficultyId] : undefined;
  return override ?? GOALS[difficultyId];
}
