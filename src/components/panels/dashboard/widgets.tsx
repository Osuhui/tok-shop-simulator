import React from 'react';
import { ClickableCard } from '../../ui/ClickableCard';
import { Tooltip } from '../../ui/Tooltip';

/** 看板顶部的指标卡（带术语提示） */
export const KpiCard: React.FC<{ label: string; value: string; color: string; hint?: string }> = ({
  label,
  value,
  color,
  hint,
}) => {
  const colorMap: Record<string, string> = {
    amber: 'text-amber-300',
    emerald: 'text-emerald-300',
    rose: 'text-rose-300',
    purple: 'text-purple-200',
    cyan: 'text-teal-300',
    sky: 'text-sky-300',
    slate: 'text-slate-300',
  };
  const dotMap: Record<string, string> = {
    amber: 'bg-amber-300',
    emerald: 'bg-emerald-300',
    rose: 'bg-rose-300',
    purple: 'bg-purple-300',
    cyan: 'bg-teal-300',
    sky: 'bg-sky-300',
    slate: 'bg-slate-400',
  };
  return (
    <div className="rounded-2xl border border-white/[0.07] bg-white/[0.025] p-3.5 text-left transition-colors hover:bg-white/[0.04]">
      <p className="mb-2 flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
        <span className={`h-1.5 w-1.5 rounded-full ${dotMap[color] ?? 'bg-slate-400'}`} />
        {hint ? (
          <Tooltip content={hint} widthClass="w-56">
            <span className="cursor-help underline decoration-dotted decoration-slate-600">
              {label} <span className="text-slate-600">ⓘ</span>
            </span>
          </Tooltip>
        ) : (
          label
        )}
      </p>
      <p className={`font-mono text-xl font-bold tracking-tight tabular-nums ${colorMap[color] ?? 'text-slate-200'}`}>{value}</p>
    </div>
  );
};

/** 目标完成度的环形图 */
export const RingProgress: React.FC<{ pct: number; color: string; label: string }> = ({ pct, color, label }) => {
  const r = 28;
  const circ = 2 * Math.PI * r;
  const clamped = Math.max(0, Math.min(1, pct));
  return (
    <div className="flex flex-col items-center gap-1">
      <svg width="72" height="72" viewBox="0 0 72 72">
        <circle cx="36" cy="36" r={r} fill="none" stroke="#1e293b" strokeWidth="6" />
        <circle
          cx="36"
          cy="36"
          r={r}
          fill="none"
          stroke={color}
          strokeWidth="5"
          strokeDasharray={circ}
          strokeDashoffset={circ * (1 - clamped)}
          strokeLinecap="round"
          transform="rotate(-90 36 36)"
          style={{ transition: 'stroke-dashoffset 0.8s ease-out', filter: `drop-shadow(0 0 4px ${color}40)` }}
        />
        <text
          x="36"
          y="40"
          textAnchor="middle"
          fill="#f1f5f9"
          fontSize="14"
          fontWeight="bold"
          fontFamily="JetBrains Mono, monospace"
        >
          {Math.round(clamped * 100)}%
        </text>
      </svg>
      <span className="text-[10px] text-slate-500">{label}</span>
    </div>
  );
};

/** 键值行（市场概况等） */
export const InfoRow: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <div>
    <span className="text-slate-500 text-xs">{label}</span>
    <p className="text-slate-300 text-sm">{value}</p>
  </div>
);

/** 新手引导单步（可点击跳转） */export const OnboardStep: React.FC<{
  done: boolean;
  title: string;
  hint: string;
  panel?: string;
  onNavigate?: (panel: string) => void;
}> = ({ done, title, hint, panel, onNavigate }) => (
  <ClickableCard
    disabled={done}
    ariaLabel={title}
    onClick={() => panel && onNavigate?.(panel)}
    className={`flex items-center gap-3 p-2.5 rounded-xl transition-all ${
      done ? 'bg-emerald-500/5' : 'bg-slate-800/40 border-l-2 border-purple-500 cursor-pointer hover:bg-slate-800/70'
    }`}
  >
    <span
      className={`w-6 h-6 rounded-full flex items-center justify-center text-xs shrink-0 ${
        done ? 'bg-emerald-500 text-white shadow-glow-emerald' : 'bg-slate-700 text-slate-400'
      }`}
    >
      {done ? '✓' : ''}
    </span>
    <div className="flex-1 min-w-0">
      <p className={`text-sm truncate ${done ? 'text-emerald-300/60 line-through' : 'text-slate-200'}`}>{title}</p>
      {!done && <p className="text-[11px] text-slate-500">{hint}</p>}
    </div>
    {!done && panel && <span className="text-[11px] text-purple-400 shrink-0 font-medium">去完成 →</span>}
  </ClickableCard>
);
