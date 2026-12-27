// ============================================================
// 五轴画像判定（附录 C.8）
// 独立于 React 组件文件，便于复用与单测，也避免 fast-refresh 警告
// ============================================================
import type { GameState, RelationId } from '../../game/types';
import { computeNetWorth } from '../../game/engine/valuation';

/** 画像类型 */
export type PortraitType =
  | 'thin_margin'     // 薄利多销
  | 'brand'           // 品牌型
  | 'supply_chain'    // 供应链型
  | 'capital'         // 资本型
  | 'solo'            // 独行侠
  | 'bankrupt'        // 破产
  | 'survivor';       // 幸存者

/** 画像定义 */
export interface PortraitDef {
  type: PortraitType;
  icon: string;
  name: string;
  epitaph: (state: GameState) => string;
  condition: (state: GameState) => boolean;
}

/** 计算关系均值 */
export function getRelationAverage(relations: Record<RelationId, { trust: number }>): number {
  const values = Object.values(relations).map((r) => r.trust);
  return values.reduce((a, b) => a + b, 0) / values.length;
}

/** 计算扩张度（0-100） */
export function getExpansionScore(state: GameState): number {
  const regionCount = state.player.unlockedRegions.length;
  const shopLevel = state.player.shopLevel;
  const employeeCount = state.employees.length;
  return Math.min(100, (regionCount * 15) + (shopLevel * 8) + (employeeCount * 5));
}

/** 画像定义表 */
const PORTRAITS: PortraitDef[] = [
  {
    type: 'thin_margin',
    icon: '🧾',
    name: '薄利多销',
    condition: (state) => state.player.reputation >= 80,
    epitaph: (state) => {
      const orders = state.player.totalOrdersCompleted;
      return `你从没做过品牌，但回头客是同行两倍。${orders} 笔订单，每一单都是信誉的积累。`;
    },
  },
  {
    type: 'brand',
    icon: '🏷️',
    name: '品牌型',
    condition: (state) => (state.storyFlags?.['brand_owned'] ?? false) && state.player.reputation >= 70,
    epitaph: () => '你把一个白牌产品，做成了有人认的名字。',
  },
  {
    type: 'supply_chain',
    icon: '🏭',
    name: '供应链型',
    condition: (state) => (state.relations?.supplier?.trust ?? 0) > 60,
    epitaph: () => '你赢在别人等货的时候，你的货已经在路上了。',
  },
  {
    type: 'capital',
    icon: '💼',
    name: '资本型',
    condition: (state) => state.pact?.kind === 'investor',
    epitaph: (state) => {
      const share = state.pact?.share ?? 0.3;
      return `你换来了三倍规模，也换来了每周一次董事会。出让 ${Math.round(share * 100)}% 的股份，值得吗？`;
    },
  },
  {
    type: 'solo',
    icon: '🚶',
    name: '独行侠',
    condition: (state) => state.employees.length === 0 && state.player.shopLevel >= 7,
    epitaph: (state) => `你一个人做到 Lv.${state.player.shopLevel}，代价是错过了那次黑五。`,
  },
  {
    type: 'bankrupt',
    icon: '💸',
    name: '破产创业者',
    condition: (state) => computeNetWorth(state) < 0,
    epitaph: (state) => {
      const debt = Math.abs(Math.round(computeNetWorth(state)));
      return `资金链断裂，负债 $${debt.toLocaleString()}。但每一次失败都是下一局的学费。`;
    },
  },
  {
    type: 'survivor',
    icon: '🌱',
    name: '幸存者',
    condition: (state) => computeNetWorth(state) >= 0, // 只有正净资产才算幸存
    epitaph: () => '你没赢，但你活下来了。下一局你知道该先做什么。',
  },
];

/** 判定画像 */
export function judgePortrait(state: GameState): PortraitDef {
  for (const portrait of PORTRAITS) {
    if (portrait.condition(state)) return portrait;
  }
  return PORTRAITS[PORTRAITS.length - 1]; // survivor
}
