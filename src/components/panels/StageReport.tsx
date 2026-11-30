// ============================================================
// StageReport：经营回顾页 + 画像判定（附录 C.8）
// - P0-3：结算页顶部新增"数据归因"（为什么输/为什么赢），画像与墓志铭降为情绪层
// - 五轴画像：净资产、声誉、关系均值、控制权、扩张度
// - 6 种成功画像 + 1 种幸存者
// ============================================================
import React, { useEffect, useMemo, useRef } from 'react';
import type { GameState, RelationId, StoryLogEntry } from '../../game/types';
import { computeNetWorth } from '../../game/engine/valuation';
import { buildEndReport } from '../../game/systems/EndReport';
import { useGameStore } from '../../stores/gameStore';
import { track } from '../../utils/telemetry';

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
interface PortraitDef {
  type: PortraitType;
  icon: string;
  name: string;
  epitaph: (state: GameState) => string;
  condition: (state: GameState) => boolean;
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

/** 找出经营利润最高的一天 */
function findBestDay(state: GameState): { day: number; profit: number } | null {
  const metrics = state.metricsHistory;
  if (!metrics?.revenue.length) return null;
  const days = metrics.days?.length === metrics.revenue.length
    ? metrics.days
    : metrics.revenue.map((_, index) => state.player.day - metrics.revenue.length + index + 1);
  let best: { day: number; profit: number } | null = null;
  metrics.revenue.forEach((revenue, index) => {
    const profit = revenue - (metrics.expense[index] ?? 0);
    if (profit > 0 && (!best || profit > best.profit)) {
      best = { day: days[index], profit };
    }
  });
  return best;
}

/** 统计差评条数 */
function countBadReviews(state: GameState): number {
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
  const badReviewCount = useMemo(() => countBadReviews(state), [state]);
  const netWorth = useMemo(() => computeNetWorth(state), [state]);

  // 阅读至少 15 秒或点击继续后，才把终局复盘计为完成。
  const report = useMemo(() => buildEndReport(state, state.endReason), [state]);
  const clickedNextRef = useRef(false);
  const markEndReportReviewed = useGameStore((s) => s.markEndReportReviewed);

  useEffect(() => {
    const openedAt = Date.now();
    const day = state.player.day;
    return () => {
      // eslint-disable-next-line react-hooks/exhaustive-deps
      const clicked = clickedNextRef.current;
      if (clicked || Date.now() - openedAt >= 15_000) markEndReportReviewed();
      track('end_report_view', day, {
        reason: report.reason,
        durationMs: Date.now() - openedAt,
        clickedNext: clicked,
      });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleContinue = () => {
    clickedNextRef.current = true;
    markEndReportReviewed();
    onContinue();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm">
      <div className="max-w-2xl w-full mx-4 bg-gradient-to-b from-slate-900 to-slate-800 rounded-2xl shadow-2xl overflow-hidden max-h-[92vh] overflow-y-auto">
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
          {/* Section 0（P0-3）：数据归因——先讲"为什么"，再讲"你像谁" */}
          <section>
            <h3 className="text-lg font-semibold text-rose-400 mb-1">为什么是这个结果</h3>
            <p className="text-xs text-slate-500 mb-3">
              以下每一条都能从账本 / 库存 / 订单 / 税务数据里反推出来，不是套模板的安慰话。
            </p>

            <div className="grid grid-cols-3 gap-2 mb-3">
              {report.summary.map((metric) => (
                <div key={metric.label} className="rounded-lg bg-slate-800/60 p-2 text-center">
                  <p className="text-[10px] text-slate-500">{metric.label}</p>
                  <p
                    className={`text-sm font-bold font-mono tabular-nums ${
                      metric.tone === 'bad'
                        ? 'text-rose-400'
                        : metric.tone === 'good'
                          ? 'text-emerald-400'
                          : 'text-slate-200'
                    }`}
                  >
                    {metric.value}
                  </p>
                </div>
              ))}
            </div>

            {report.noIssueFound ? (
              <p className="text-sm text-emerald-300">
                ✅ 没有触发任何问题规则：这一局的账本和运营指标都在健康区间。
              </p>
            ) : (
              <div className="space-y-2">
                {report.attributions.map((attr) => (
                  <div
                    key={attr.id}
                    className={`rounded-xl border p-3 ${
                      attr.severity === 'critical'
                        ? 'border-rose-500/40 bg-rose-500/5'
                        : 'border-amber-500/40 bg-amber-500/5'
                    }`}
                  >
                    <p className="text-sm font-semibold text-slate-100">
                      {attr.severity === 'critical' ? '🚨' : '⚠️'} {attr.symptom}
                    </p>
                    <p className="text-xs text-amber-300 mt-1.5">
                      <span className="text-slate-500">直接原因：</span>
                      {attr.direct}
                    </p>
                    <p className="text-xs text-rose-300 mt-1">
                      <span className="text-slate-500">根本原因：</span>
                      {attr.root}
                    </p>
                    <p className="text-[11px] text-slate-500 font-mono mt-1">{attr.evidence}</p>
                    <ul className="mt-1.5 space-y-0.5">
                      {attr.suggestions.map((s) => (
                        <li key={s} className="text-xs text-slate-300 flex items-start gap-1.5">
                          <span className="text-emerald-400 shrink-0">✓</span>
                          <span>{s}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Section 1: Turning Points */}
          <section>
            <h3 className="text-lg font-semibold text-amber-400 mb-3">你的三个转折</h3>
            <ul className="space-y-2 text-slate-300">
              {turningPoints.length > 0 ? (
                turningPoints.map((tp) => (
                  <li key={`${tp.nodeId}-${tp.day}`} className="flex items-start gap-2">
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
                  <span>近 30 天经营利润最高的一天是第 {bestDay.day} 天，当日经营利润 +${bestDay.profit.toLocaleString()}</span>
                </li>
              )}
              {badReviewCount > 0 && (
                <li className="flex items-start gap-2">
                  <span className="text-red-500 mt-1">⚠️</span>
                  <span>累计收到 {badReviewCount} 条差评</span>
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
            onClick={handleContinue}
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
