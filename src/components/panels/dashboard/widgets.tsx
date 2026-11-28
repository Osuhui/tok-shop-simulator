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
    amber: 'text-amber-400',
    emerald: 'text-emerald-400',
    rose: 'text-rose-400',
    purple: 'text-purple-400',
    cyan: 'text-cyan-400',
    sky: 'text-sky-400',
    slate: 'text-slate-400',
  };
  return (
    <div className="glass p-3 text-center">
      <p className="text-xs text-slate-500 mb-1 flex items-center justify-center gap-1">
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
      <p className={`text-lg font-bold font-mono tabular-nums ${colorMap[color] ?? 'text-slate-200'}`}>{value}</p>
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

/** 流程地图入口卡（P0-1）：看板顶部的"我在哪 / 下一步做什么" */
export const FlowCard: React.FC<{
  done: number;
  total: number;
  nextTitle?: string;
  nextIndex?: number;
  nextWhy?: string;
  onOpen: () => void;
}> = ({ done, total, nextTitle, nextIndex, nextWhy, onOpen }) => (
  <div className="glass-panel border-purple-500/30 mb-4">
    <div className="flex items-start justify-between gap-3 mb-2">
      <div className="min-w-0">
        <h4 className="text-sm font-bold text-purple-300">🧭 开店流程地图</h4>
        <p className="text-[11px] text-slate-500 mt-0.5">
          真实跨境开店的 14 步：先资质、再货、再卖、最后才是钱。
        </p>
      </div>
      <span className="text-xs font-mono tabular-nums text-slate-400 shrink-0">
        {done}/{total}
      </span>
    </div>

    <div className="w-full bg-slate-800/60 rounded-full h-1.5 overflow-hidden mb-2">
      <div
        className="h-1.5 rounded-full bg-gradient-to-r from-purple-500 to-fuchsia-400 transition-all duration-500"
        style={{ width: `${total > 0 ? Math.min(100, (done / total) * 100) : 0}%` }}
      />
    </div>

    {nextTitle ? (
      <p className="text-xs text-slate-300 mb-2">
        <span className="text-rose-400 font-medium">下一步（第 {nextIndex} 步）：</span>
        {nextTitle}
        {nextWhy && <span className="block text-[11px] text-slate-500 mt-0.5 truncate">{nextWhy}</span>}
      </p>
    ) : (
      <p className="text-xs text-emerald-300 mb-2">✅ 14 步已全部走完，去复盘这一局。</p>
    )}

    <button
      onClick={onOpen}
      className="w-full bg-purple-600 hover:bg-purple-700 text-white text-xs font-medium py-2 rounded-lg cursor-pointer transition-colors"
    >
      打开流程地图 →
    </button>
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
