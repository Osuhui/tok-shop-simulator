import React, { useEffect, useRef } from 'react';
import { Panel } from '../ui/Panel';
import { useGameStore } from '../../stores/gameStore';
import { buildEndReport, type EndReport } from '../../game/systems/EndReport';
import { track } from '../../utils/telemetry';

interface Props {
  onClose: () => void;
}

/**
 * 失败归因报告（P0-3）
 * - 随时可开：即使还在经营中，也能看到"如果现在结束，问题会是什么"
 * - 数据驱动：所有内容由 buildEndReport 从 state 现算，读不到数据就说读不到
 * - 停留至少 15 秒或确认建议后，才计为流程第 14 步完成
 */
export const EndReportPanel: React.FC<Props> = ({ onClose }) => {
  // 订阅游戏天数：面板开着时每过一天就重新取一次数（而不是打开时的死快照）。
  // buildEndReport 只是一次 inventory/orders 遍历，不做 memo 更简单也够快。
  useGameStore((s) => s.player.day);
  const report = buildEndReport(useGameStore.getState());

  // 停留时长验收（≥15s 或点击"下次建议"）：离开时打点
  const clickedNextRef = useRef(false);
  const markEndReportReviewed = useGameStore((s) => s.markEndReportReviewed);

  useEffect(() => {
    const openedAt = Date.now();
    const day = useGameStore.getState().player.day;
    return () => {
      // 卸载时读 ref 是刻意的：这里只需要"离开这一刻"的最终值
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

  return (
    <Panel title="🔍 归因报告：为什么会这样" onClose={onClose}>
      <p className="text-xs text-slate-400 mb-4">
        这份报告不看"你运气好不好"，只从你的账本、库存和订单里找原因：
        <span className="text-slate-300">现象 → 直接原因 → 根本原因 → 下次怎么改</span>。
      </p>

      <SummaryStrip report={report} />

      {report.reason === 'preview' && (
        <div className="rounded-xl border border-cyan-500/30 bg-cyan-500/5 p-3 mb-4">
          <p className="text-xs text-cyan-200 font-medium">这是中途预览，不是终局结算。</p>
          <p className="text-[11px] text-slate-400 mt-1">报告按“如果今天结束”评估进度；你仍可继续经营到目标日。</p>
        </div>
      )}

      {report.noIssueFound ? (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4">
          <p className="text-sm text-emerald-300 font-medium">✅ 目前没有触发任何问题规则</p>
          <p className="text-xs text-slate-400 mt-1">
            账本、库存、订单、税务四项数据都在健康区间。继续跑下去，这份报告会自动更新。
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {report.attributions.map((attr) => (
            <div
              key={attr.id}
              className={`rounded-xl border p-3 ${
                attr.severity === 'critical'
                  ? 'border-rose-500/40 bg-rose-500/5'
                  : 'border-amber-500/40 bg-amber-500/5'
              }`}
            >
              <div className="flex items-start gap-2">
                <span className="text-base shrink-0">{attr.severity === 'critical' ? '🚨' : '⚠️'}</span>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-100">{attr.symptom}</p>
                  <div className="mt-2 space-y-1.5">
                    <Layer label="直接原因" value={attr.direct} tone="text-amber-300" />
                    <Layer label="根本原因" value={attr.root} tone="text-rose-300" />
                    <Layer label="数据证据" value={attr.evidence} tone="text-slate-400" mono />
                  </div>
                  <div className="mt-2 rounded-lg bg-slate-900/60 p-2">
                    <p className="text-[10px] text-slate-500 mb-1">下次建议</p>
                    <ul className="space-y-1">
                      {attr.suggestions.map((s) => (
                        <li key={s} className="text-xs text-slate-300 flex items-start gap-1.5">
                          <span className="text-emerald-400 shrink-0">✓</span>
                          <span>{s}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <button
        onClick={() => {
          clickedNextRef.current = true;
          markEndReportReviewed();
          onClose();
        }}
        className="w-full mt-4 bg-slate-700 hover:bg-slate-600 text-white text-sm py-2 rounded-lg cursor-pointer transition-colors"
      >
        我知道了，下次按建议改
      </button>
    </Panel>
  );
};

const Layer: React.FC<{ label: string; value: string; tone: string; mono?: boolean }> = ({
  label,
  value,
  tone,
  mono,
}) => (
  <div className="flex gap-2">
    <span className="text-[10px] text-slate-500 w-14 shrink-0 pt-0.5">{label}</span>
    <span className={`text-xs leading-relaxed ${tone} ${mono ? 'font-mono' : ''}`}>{value}</span>
  </div>
);

const SummaryStrip: React.FC<{ report: EndReport }> = ({ report }) => (
  <div className="grid grid-cols-3 gap-2 mb-4">
    {report.summary.map((metric) => (
      <div key={metric.label} className="rounded-lg bg-slate-800/40 p-2 text-center">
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
);
