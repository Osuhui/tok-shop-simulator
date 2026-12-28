import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Panel } from '../ui/Panel';
import { ProgressBar } from '../ui/ProgressBar';
import { useGameStore } from '../../stores/gameStore';
import {
  deriveFlow,
  deriveStarterFlow,
  FLOW_STAGE_LABEL,
  type FlowStage,
  type FlowStepProgress,
} from '../../game/systems/FlowMap';
import { track } from '../../utils/telemetry';

interface Props {
  onClose: () => void;
}

const STAGE_ORDER: FlowStage[] = ['entry', 'product', 'grow', 'capital'];

export const FlowMapPanel: React.FC<Props> = ({ onClose }) => {
  const player = useGameStore((s) => s.player);
  const certificates = useGameStore((s) => s.certificates);
  const inventory = useGameStore((s) => s.inventory);
  const orders = useGameStore((s) => s.orders);
  const tax = useGameStore((s) => s.tax);
  const reviews = useGameStore((s) => s.reviews);
  const difficultyId = useGameStore((s) => s.difficultyId);
  const mainCategory = useGameStore((s) => s.mainCategory);
  const workflowFlags = useGameStore((s) => s.workflowFlags);
  const storyFlags = useGameStore((s) => s.storyFlags);
  const setActivePanel = useGameStore((s) => s.setActivePanel);

  const flowInput = useMemo(
    () => ({
      player,
      certificates,
      inventory,
      orders,
      tax,
      reviews,
      difficultyId,
      mainCategory,
      workflowFlags,
      storyFlags,
    }),
    [player, certificates, inventory, orders, tax, reviews, difficultyId, mainCategory, workflowFlags, storyFlags],
  );
  const summary = useMemo(() => deriveFlow(flowInput), [flowInput]);
  const starter = useMemo(() => deriveStarterFlow(flowInput), [flowInput]);

  // 默认展开"下一步该做的"那一步：打开面板就能看到现在该干什么
  const [expanded, setExpanded] = useState<string | null>(summary.next?.step.id ?? null);
  const viewStartRef = useRef<number>(Date.now());
  const expandedRef = useRef<string | null>(expanded);
  expandedRef.current = expanded;

  // 埋点：flow_map_open / flow_step_view(stepId, day, durationMs)
  useEffect(() => {
    track('flow_map_open', player.day, { done: summary.done, total: summary.total });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const openStep = (id: string) => {
    const now = Date.now();
    const prev = expandedRef.current;
    if (prev && prev !== id) {
      track('flow_step_view', player.day, { stepId: prev, durationMs: now - viewStartRef.current });
    }
    viewStartRef.current = now;
    setExpanded((cur) => (cur === id ? null : id));
  };

  return (
    <Panel title="🧭 开店流程地图（14 步）" onClose={onClose}>
      {/* 新手先看 7 步主线，想深挖再看下面完整 14 步 */}
      <div className="mb-4 rounded-xl border border-purple-500/25 bg-purple-500/[0.06] p-3">
        <div className="mb-2 flex items-center justify-between">
          <p className="text-xs font-bold text-purple-200">新手 7 步主线</p>
          <span className="font-mono text-[11px] text-slate-500">{starter.done}/{starter.total}</span>
        </div>
        <div className="grid gap-1.5 sm:grid-cols-2">
          {starter.steps.map((s) => (
            <div
              key={s.def.id}
              className={`flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-[11px] ${
                s.active ? 'bg-purple-500/15 text-purple-100' : 'text-slate-400'
              }`}
            >
              <span>{s.done ? '✅' : s.active ? '▶️' : '○'}</span>
              <span className="font-medium">{s.def.index}. {s.def.title}</span>
              <span className="ml-auto text-[10px] text-slate-500">{s.def.desc}</span>
            </div>
          ))}
        </div>
      </div>
      <div className="mb-4">
        <ProgressBar
          value={summary.done}
          max={Math.max(1, summary.total)}
          color="#a855f7"
          showLabel
          label="流程完成度"
          display={`${summary.done} / ${summary.total} 步`}
          glow
        />
        <p className="text-[11px] text-slate-500 mt-2">
          这是一条真实跨境开店的链路：<span className="text-slate-400">先有资质，再有货，再卖出去，最后才谈得上赚钱</span>。
          每步都标了真实耗时与花费——游戏是沙盘，真实数字以这里为准。
        </p>
      </div>

      {summary.next ? (
        <div className="mb-4 rounded-xl border border-purple-500/40 bg-purple-500/10 p-3">
          <p className="text-[11px] text-purple-300 mb-1">👉 下一步该做</p>
          <p className="text-sm font-semibold text-slate-100">
            第 {summary.next.step.index} 步 · {summary.next.step.title}
          </p>
          <p className="text-xs text-slate-400 mt-1">{summary.next.step.why}</p>
        </div>
      ) : (
        <div className="mb-4 rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3">
          <p className="text-sm font-semibold text-emerald-300">✅ {summary.total} 步全部走完，你已经完整走了一遍开店流程</p>
          <p className="text-xs text-slate-400 mt-1">
            下一步是复盘：打开「失败归因报告」，看看这一局是靠什么赚到钱的。
          </p>
        </div>
      )}

      <div className="space-y-4">
        {STAGE_ORDER.map((stage) => {
          const steps = summary.steps.filter((s) => s.step.stage === stage);
          if (steps.length === 0) return null;
          const stageDone = steps.filter((s) => s.done).length;
          return (
            <section key={stage}>
              <div className="flex items-center justify-between mb-2">
                <h4 className="text-xs font-bold text-slate-400">{FLOW_STAGE_LABEL[stage]}</h4>
                <span className="text-[10px] text-slate-600 font-mono tabular-nums">
                  {stageDone}/{steps.length}
                </span>
              </div>
              <div className="space-y-1.5">
                {steps.map((item) => (
                  <StepCard
                    key={item.step.id}
                    item={item}
                    expanded={expanded === item.step.id}
                    onToggle={() => openStep(item.step.id)}
                    onGo={() => item.step.panel && setActivePanel(item.step.panel)}
                  />
                ))}
              </div>
            </section>
          );
        })}
      </div>

      <p className="text-[10px] text-slate-600 mt-4 leading-relaxed">
        说明：本图是真实流程的<span className="text-slate-500">简化沙盘</span>，用于建立顺序感与风险预期，不是报价单。
        各地政策与平台规则会变，实际操作请以当地工商、税务与平台后台为准。
      </p>
    </Panel>
  );
};

const StepCard: React.FC<{
  item: FlowStepProgress;
  expanded: boolean;
  onToggle: () => void;
  onGo: () => void;
}> = ({ item, expanded, onToggle, onGo }) => {
  const { step, done, active, applicable } = item;

  return (
    <div
      className={`rounded-xl border transition-colors ${
        active
          ? 'border-purple-500/60 bg-purple-500/10'
          : done
            ? 'border-emerald-500/20 bg-emerald-500/5'
            : 'border-slate-700/40 bg-slate-800/30'
      }`}
    >
      <button
        onClick={onToggle}
        aria-expanded={expanded}
        className="w-full flex items-center gap-3 p-2.5 text-left cursor-pointer"
      >
        <span
          className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] shrink-0 font-bold ${
            done
              ? 'bg-emerald-500 text-white'
              : active
                ? 'bg-purple-500 text-white'
                : 'bg-slate-700 text-slate-400'
          }`}
        >
          {done ? '✓' : step.index}
        </span>
        <div className="flex-1 min-w-0">
          <p className={`text-sm truncate ${done ? 'text-emerald-300/70' : 'text-slate-200'}`}>
            {step.title}
            {!applicable && <span className="text-[10px] text-slate-500 ml-2">（本站点不适用）</span>}
          </p>
          {!done && applicable && <p className="text-[11px] text-slate-500 truncate">{step.realDays} · {step.realCost}</p>}
        </div>
        <span className="text-[10px] text-slate-500 shrink-0">{expanded ? '收起' : '展开'}</span>
      </button>

      {expanded && (
        <div className="px-3 pb-3 pt-0 space-y-2">
          <InfoBlock label="为什么必须做" value={step.why} tone="slate" />
          <div className="grid grid-cols-2 gap-2">
            <InfoBlock label="真实耗时" value={step.realDays} tone="cyan" />
            <InfoBlock label="真实花费" value={step.realCost} tone="amber" />
          </div>
          <InfoBlock label="常见坑" value={step.pitfall} tone="rose" />
          <InfoBlock label="游戏内取值（简化）" value={step.gameValue} tone="purple" />
          {!applicable && step.notApplicableNote && (
            <InfoBlock label="为什么这步在你的站点不适用" value={step.notApplicableNote} tone="slate" />
          )}
          {!done && applicable && step.panel && (
            <button
              onClick={onGo}
              className="w-full mt-1 bg-purple-600 hover:bg-purple-700 text-white text-xs font-medium py-2 rounded-lg cursor-pointer transition-colors"
            >
              去完成这一步 →
            </button>
          )}
        </div>
      )}
    </div>
  );
};

const TONE: Record<string, string> = {
  slate: 'text-slate-300',
  cyan: 'text-cyan-300',
  amber: 'text-amber-300',
  rose: 'text-rose-300',
  purple: 'text-purple-300',
};

const InfoBlock: React.FC<{ label: string; value: string; tone: keyof typeof TONE }> = ({ label, value, tone }) => (
  <div className="rounded-lg bg-slate-900/50 px-2.5 py-2">
    <p className="text-[10px] text-slate-500 mb-0.5">{label}</p>
    <p className={`text-xs leading-relaxed ${TONE[tone]}`}>{value}</p>
  </div>
);
