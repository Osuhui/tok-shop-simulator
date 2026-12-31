// ============================================================
// StageReport：经营回顾页 + 画像判定（附录 C.8）
// - P0-3：结算页顶部新增"数据归因"（为什么输/为什么赢），画像与墓志铭降为情绪层
// - 五轴画像：净资产、声誉、关系均值、控制权、扩张度
// - 6 种成功画像 + 1 种幸存者
// ============================================================
import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { GameState, StoryLogEntry } from '../../game/types';
import { computeNetWorth } from '../../game/engine/valuation';
import { buildEndReport } from '../../game/systems/EndReport';
import { buildStudentReport } from '../../game/systems/StudentReport';
import { downloadTextFile, fileStamp } from '../../utils/download';
import { useGameStore } from '../../stores/gameStore';
import { track } from '../../utils/telemetry';
import { getExpansionScore, getRelationAverage, judgePortrait } from './stagePortrait';
import { buildStoryRecap, formatStoryEntry, groupStoryRecapByAct } from '../../game/systems/StoryRecap';
import { recordUnlockedEnding } from '../../game/systems/EndingGallery';
import { RunComparisonCard } from './RunComparisonCard';

/** 提取三个转折点 */
function getTurningPoints(storyLog: StoryLogEntry[]): StoryLogEntry[] {
  // 优先选择幕分叉节点
  const forks = storyLog.filter((e) => e.nodeId.includes('act'));
  if (forks.length >= 3) return forks.slice(0, 3);

  // 否则取前 3 个有记录的选择
  return storyLog.slice(0, 3);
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
  const storyRecap = useMemo(() => buildStoryRecap(state.storyLog), [state.storyLog]);
  const storyGroups = useMemo(() => groupStoryRecapByAct(storyRecap), [storyRecap]);
  const bestDay = useMemo(() => findBestDay(state), [state]);
  const badReviewCount = useMemo(() => countBadReviews(state), [state]);
  const netWorth = useMemo(() => computeNetWorth(state), [state]);
  const [showExport, setShowExport] = useState(false);
  const [studentName, setStudentName] = useState('');
  const [classCode, setClassCode] = useState('');
  const [exportMsg, setExportMsg] = useState('');

  // 阅读至少 15 秒或点击继续后，才把终局复盘计为完成。
  const report = useMemo(() => buildEndReport(state, state.endReason), [state]);
  const clickedNextRef = useRef(false);
  const markEndReportReviewed = useGameStore((s) => s.markEndReportReviewed);

  useEffect(() => {
    const openedAt = Date.now();
    const day = state.player.day;
    if (state.endReason === 'victory') {
      recordUnlockedEnding(state.identityId, state.player.currentRegion);
    }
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

  const handleExportReport = () => {
    const payload = buildStudentReport(state, { studentName, classCode });
    const ok = downloadTextFile(
      `tokshop-report-day${state.player.day}-${fileStamp()}.json`,
      JSON.stringify(payload, null, 2),
    );
    setExportMsg(
      ok
        ? '已下载成绩单 JSON，请交给老师或保存到班级文件夹。'
        : '导出失败：当前环境不支持下载文件。',
    );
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
          <RunComparisonCard state={state} onRestart={onRestart} />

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

            {report.epilogue && (
              <div className="mb-3 rounded-xl border border-purple-300/20 bg-purple-300/[0.06] p-3">
                <p className="text-[11px] font-bold tracking-wide text-purple-200">
                  🎬 {report.epilogue.identityTitle} × {report.epilogue.regionTitle}
                </p>
                <p className="mt-1 text-xs leading-relaxed text-slate-300">{report.epilogue.identityLine}</p>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-400">{report.epilogue.regionLine}</p>
              </div>
            )}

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
                    <span>{formatStoryEntry(tp)}</span>
                  </li>
                ))
              ) : (
                <li className="text-slate-500 italic">这一局平淡无奇，没有大起大落。</li>
              )}
            </ul>

            {storyRecap.length > 0 && (
              <details className="mt-4 rounded-xl border border-slate-700/60 bg-slate-900/40 p-3">
                <summary className="cursor-pointer text-sm font-medium text-amber-200">
                  📖 本局完整故事线（{storyRecap.length} 个节点）
                </summary>
                <p className="mt-2 text-[11px] leading-relaxed text-slate-500">
                  按发生顺序记录本局做过的剧情选择，与上面的三个转折互相印证。
                </p>
                <div className="mt-3 space-y-3">
                  {storyGroups.map((group) => (
                    <div key={group.act}>
                      <p className="text-[11px] font-semibold tracking-wide text-slate-400">{group.label}</p>
                      <ul className="mt-1.5 space-y-1.5">
                        {group.items.map((item) => (
                          <li
                            key={`${item.day}-${item.nodeId}-${item.choiceId}`}
                            className="flex items-start gap-2 text-xs leading-relaxed text-slate-300"
                          >
                            <span className="mt-[5px] h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500/70" />
                            <span>
                              <span className="font-mono text-slate-500">第 {item.day} 天</span>
                              {' · '}
                              {item.nodeName}：{item.choiceLabel}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              </details>
            )}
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

        {showExport && (
          <div className="px-8 pb-5 border-t border-slate-700/60 pt-5 bg-slate-900/40">
            <p className="text-sm font-semibold text-cyan-300">📄 导出成绩单（给老师汇总）</p>
            <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
              只包含本局经营结果、评级、归因和关键抉择，不包含账号、设备或完整存档。
              昵称和班级码可留空；为避免收集真实身份信息，建议使用昵称或学号。
            </p>
            <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="text"
                value={studentName}
                maxLength={40}
                onChange={(e) => setStudentName(e.target.value)}
                placeholder="昵称 / 学号（可选）"
                aria-label="昵称或学号"
              />
              <input
                type="text"
                value={classCode}
                maxLength={40}
                onChange={(e) => setClassCode(e.target.value)}
                placeholder="班级码（可选，如 SEA-2026A）"
                aria-label="班级码"
              />
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <button
                onClick={handleExportReport}
                className="px-4 py-2 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-sm text-white font-medium transition-colors cursor-pointer"
              >
                下载成绩单 JSON
              </button>
              <span className="text-[11px] text-slate-400">{exportMsg}</span>
            </div>
          </div>
        )}

        {/* Footer */}
        <div className="px-8 py-6 bg-slate-900/50 flex flex-wrap gap-4 justify-between items-center">
          <button
            onClick={() => {
              setShowExport((v) => !v);
              setExportMsg('');
            }}
            className="px-5 py-2 border border-slate-600 hover:border-cyan-400 hover:text-cyan-200 text-slate-300 rounded-lg transition-colors cursor-pointer"
          >
            {showExport ? '收起成绩单' : '📄 导出成绩单'}
          </button>
          <div className="flex gap-4">
            <button
              onClick={handleContinue}
              className="px-6 py-2 bg-slate-700 hover:bg-slate-600 text-white rounded-lg transition-colors cursor-pointer"
            >
              继续
            </button>
            <button
              onClick={onRestart}
              className="px-6 py-2 bg-amber-600 hover:bg-amber-500 text-white rounded-lg transition-colors cursor-pointer"
            >
              新一局
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default StageReport;
