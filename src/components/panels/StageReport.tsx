// ============================================================
// StageReport：经营回顾页 + 画像判定（附录 C.8）
// - 五轴画像：净资产、声誉、关系均值、控制权、扩张度
// - 6 种成功画像 + 1 种幸存者
// - 三段式回顾：转折、数字之外、墓志铭
// ============================================================
import React, { useMemo } from 'react';
import type { GameState, RelationId, StoryLogEntry } from '../../game/types';
import { getProduct } from '../../game/data/products';

/** 画像类型 */
export type PortraitType =
  | 'thin_margin'     // 薄利多销
  | 'brand'           // 品牌型
  | 'supply_chain'    // 供应链型
  | 'capital'         // 资本型
  | 'solo'            // 独行侠
  | 'survivor';       // 幸存者

/** 画像定义 */
interface PortraitDef {
  type: PortraitType;
  icon: string;
  name: string;
  epitaph: (state: GameState) => string;
  condition: (state: GameState) => boolean;
}

/** 计算净资产（与 achievements.ts 口径一致） */
function computeNetWorth(state: GameState): number {
  const invValue = state.inventory.reduce((sum: number, it) => {
    const product = getProduct(it.productId);
    const price = it.sellingPrice ?? product?.basePrice ?? 0;
    return sum + price * it.quantity;
  }, 0);
  const debt = state.loans.reduce((sum: number, l) => sum + l.repayAmount, 0);
  return Math.round((state.player.gold + invValue - debt) * 100) / 100;
}

/** 计算关系均值 */
function getRelationAverage(relations: Record<RelationId, { trust: number }>): number {
  const values = Object.values(relations).map((r) => r.trust);
  return values.reduce((a, b) => a + b, 0) / values.length;
}

/** 计算扩张度（0-100） */
function getExpansionScore(state: GameState): number {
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
    type: 'survivor',
    icon: '🌱',
    name: '幸存者',
    condition: () => true, // 兜底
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

/** 提取三个转折点 */
function getTurningPoints(storyLog: StoryLogEntry[]): StoryLogEntry[] {
  // 优先选择幕分叉节点
  const forks = storyLog.filter((e) => e.nodeId.includes('act'));
  if (forks.length >= 3) return forks.slice(0, 3);

  // 否则取前 3 个有记录的选择
  return storyLog.slice(0, 3);
}

/** 格式化转折点描述 */
function formatTurningPoint(entry: StoryLogEntry): string {
  const nodeNames: Record<string, string> = {
    act1_first_crisis: '第一次危机',
    act2_fork: '发展路线',
    act3_choice: '终局抉择',
    open_entrepreneur: '创业起步',
    open_veteran: '老手入场',
    open_student: '校园创业',
  };
  const name = nodeNames[entry.nodeId] ?? entry.nodeId;
  return `第 ${entry.day} 天，你选择了「${name}」`;
}

/** 找出最赚钱的一天 */
function findBestDay(state: GameState): { day: number; revenue: number } | null {
  if (!state.metricsHistory?.revenue.length) return null;
  let maxRevenue = 0;
  let bestDay = 0;
  state.metricsHistory.revenue.forEach((rev, idx) => {
    if (rev > maxRevenue) {
      maxRevenue = rev;
      bestDay = idx + 1;
    }
  });
  return maxRevenue > 0 ? { day: bestDay, revenue: maxRevenue } : null;
}

/** 统计差评天数 */
function countBadReviewDays(state: GameState): number {
  return state.reviews.filter((r) => r.sentiment === 'negative').length;
}

// ============================================================
// React 组件
// ============================================================

interface StageReportProps {
  state: GameState;
  onContinue: () => void;
  onRestart: () => void;
}

export const StageReport: React.FC<StageReportProps> = ({ state, onContinue, onRestart }) => {
  const portrait = useMemo(() => judgePortrait(state), [state]);
  const turningPoints = useMemo(() => getTurningPoints(state.storyLog ?? []), [state.storyLog]);
  const bestDay = useMemo(() => findBestDay(state), [state]);
  const badReviewDays = useMemo(() => countBadReviewDays(state), [state]);
  const netWorth = useMemo(() => computeNetWorth(state), [state]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm">
      <div className="max-w-2xl w-full mx-4 bg-gradient-to-b from-slate-900 to-slate-800 rounded-2xl shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-8 pt-8 pb-4 border-b border-slate-700">
          <div className="flex items-center gap-4">
            <span className="text-5xl">{portrait.icon}</span>
            <div>
              <h2 className="text-2xl font-bold text-white">{portrait.name}</h2>
              <p className="text-slate-400">经营 {state.player.day} 天 · 净资产 ${netWorth.toLocaleString()}</p>
            </div>
          </div>
        </div>

        {/* Content */}
        <div className="px-8 py-6 space-y-6">
          {/* Section 1: Turning Points */}
          <section>
            <h3 className="text-lg font-semibold text-amber-400 mb-3">你的三个转折</h3>
            <ul className="space-y-2 text-slate-300">
              {turningPoints.length > 0 ? (
                turningPoints.map((tp, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <span className="text-amber-500 mt-1">•</span>
                    <span>{formatTurningPoint(tp)}</span>
                  </li>
                ))
              ) : (
                <li className="text-slate-500 italic">这一局平淡无奇，没有大起大落。</li>
              )}
            </ul>
          </section>

          {/* Section 2: Beyond Numbers */}
          <section>
            <h3 className="text-lg font-semibold text-emerald-400 mb-3">数字之外</h3>
            <ul className="space-y-2 text-slate-300">
              {bestDay && (
                <li className="flex items-start gap-2">
                  <span className="text-emerald-500 mt-1">📈</span>
                  <span>最赚钱的一天是第 {bestDay.day} 天，营收 ${bestDay.revenue.toLocaleString()}</span>
                </li>
              )}
              {badReviewDays > 0 && (
                <li className="flex items-start gap-2">
                  <span className="text-red-500 mt-1">⚠️</span>
                  <span>你被差评拖累过 {badReviewDays} 天</span>
                </li>
              )}
              <li className="flex items-start gap-2">
                <span className="text-blue-500 mt-1">🤝</span>
                <span>关系均值：{Math.round(getRelationAverage(state.relations))}</span>
              </li>
              <li className="flex items-start gap-2">
                <span className="text-purple-500 mt-1">📊</span>
                <span>扩张度：{Math.round(getExpansionScore(state))}/100</span>
              </li>
            </ul>
          </section>

          {/* Section 3: Epitaph */}
          <section className="pt-4 border-t border-slate-700">
            <h3 className="text-lg font-semibold text-slate-400 mb-3">一句总结</h3>
            <p className="text-white text-lg italic leading-relaxed">
              "{portrait.epitaph(state)}"
            </p>
          </section>
        </div>

        {/* Footer */}
        <div className="px-8 py-6 bg-slate-900/50 flex gap-4 justify-end">
          <button
            onClick={onContinue}
            className="px-6 py-2 bg-slate-700 hover:bg-slate-600 text-white rounded-lg transition-colors"
          >
            继续
          </button>
          <button
            onClick={onRestart}
            className="px-6 py-2 bg-amber-600 hover:bg-amber-500 text-white rounded-lg transition-colors"
          >
            新一局
          </button>
        </div>
      </div>
    </div>
  );
};

export default StageReport;
