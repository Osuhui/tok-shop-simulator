import React, { useEffect, useRef, useState } from 'react';
import type { GameState } from '../../game/types';
import { evaluateRunClose, type RunCloseResult, type RunRecord } from '../../game/systems/RunHistory';

function signedGold(value: number): string {
  return `${value >= 0 ? '+' : '−'}$${Math.abs(value).toLocaleString()}`;
}

interface CompareRowProps {
  label: string;
  current: string;
  best: string | null;
  highlight?: 'good' | 'bad' | 'neutral';
}

const CompareRow: React.FC<CompareRowProps> = ({ label, current, best, highlight = 'neutral' }) => (
  <div className="grid grid-cols-[1fr_auto_auto] items-center gap-2 rounded-lg bg-slate-900/50 px-2.5 py-2 text-xs">
    <span className="text-slate-400">{label}</span>
    <span className={`font-mono font-bold tabular-nums ${
      highlight === 'good' ? 'text-emerald-300' : highlight === 'bad' ? 'text-rose-300' : 'text-slate-100'
    }`}>
      {current}
    </span>
    <span className="w-24 text-right font-mono tabular-nums text-slate-500">
      {best === null ? '—' : `最佳 ${best}`}
    </span>
  </div>
);

function bestOrCurrent(result: RunCloseResult): RunRecord | null {
  if (result.isNewBest) return result.current;
  return result.previousBest;
}

/**
 * 结算页「本局 vs 历史最佳 + 重玩词条」
 * - 只消费 RunHistory 的纯数据；评估在挂载时执行一次（StrictMode 下用 ref 防重复写）
 * - 首通、刷新纪录、失败三种口径分别给不同语气，不把失败说成成功
 */
export const RunComparisonCard: React.FC<{ state: GameState; onRestart?: () => void }> = ({ state, onRestart }) => {
  const [result, setResult] = useState<RunCloseResult | null>(null);
  const evaluatedRef = useRef<RunCloseResult | null>(null);

  useEffect(() => {
    if (!evaluatedRef.current) evaluatedRef.current = evaluateRunClose(state);
    setResult(evaluatedRef.current);
  }, [state]);

  if (!result) return null;

  const { current, previousBest, isNewBest, firstClear, sameRun, headline, modifiers } = result;
  const victory = current.outcome === 'victory';
  const best = bestOrCurrent(result);
  const showCompare = previousBest !== null;
  const availableModifiers = modifiers.filter((m) => m.available);
  const unavailableModifiers = modifiers.filter((m) => !m.available);

  const netWorthDelta = previousBest ? current.netWorth - previousBest.netWorth : null;
  const dayDelta = previousBest ? current.day - previousBest.day : null;

  return (
    <section className="rounded-2xl border border-amber-400/25 bg-amber-400/[0.05] p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-base font-semibold text-amber-200">🏅 本局 vs 历史最佳</h3>
          <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
            {current.identityName} · {current.difficultyName} · {current.regionName}
            {sameRun ? ' · 本局成绩已记入本机纪录' : ' · 仅保存在本机浏览器'}
          </p>
        </div>
        <span className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${
          victory
            ? isNewBest
              ? 'bg-emerald-500/15 text-emerald-300'
              : 'bg-slate-700/70 text-slate-300'
            : 'bg-rose-500/15 text-rose-300'
        }`}>
          {victory ? (firstClear ? '首次通关' : isNewBest ? '刷新最佳' : '未破纪录') : '本局失败'}
        </span>
      </div>

      <p className={`mt-3 text-xs font-medium ${victory ? 'text-emerald-200' : 'text-rose-200'}`}>{headline}</p>

      {showCompare && previousBest ? (
        <div className="mt-3 space-y-1.5">
          <div className="grid grid-cols-[1fr_auto_auto] gap-2 px-2.5 text-[10px] text-slate-500">
            <span>指标</span>
            <span>本局</span>
            <span className="w-24 text-right">此前最佳</span>
          </div>
          <CompareRow
            label="净资产"
            current={`$${Math.round(current.netWorth).toLocaleString()}`}
            best={`$${Math.round(previousBest.netWorth).toLocaleString()}`}
            highlight={netWorthDelta !== null && netWorthDelta > 0 ? 'good' : netWorthDelta !== null && netWorthDelta < 0 ? 'bad' : 'neutral'}
          />
          <CompareRow
            label="店铺等级"
            current={`Lv.${current.shopLevel}`}
            best={`Lv.${previousBest.shopLevel}`}
            highlight={current.shopLevel > previousBest.shopLevel ? 'good' : current.shopLevel < previousBest.shopLevel ? 'bad' : 'neutral'}
          />
          <CompareRow
            label="经营天数"
            current={`${current.day} 天`}
            best={`${previousBest.day} 天`}
            highlight={dayDelta !== null && dayDelta < 0 ? 'good' : dayDelta !== null && dayDelta > 0 ? 'bad' : 'neutral'}
          />
          <CompareRow
            label="终局评级"
            current={current.grade || '—'}
            best={previousBest.grade || '—'}
          />
          {netWorthDelta !== null && (
            <p className="pt-1 text-[11px] text-slate-400">
              净资产较此前最佳 {signedGold(Math.round(netWorthDelta))}
              {dayDelta !== null && dayDelta !== 0
                ? `，通关日${dayDelta < 0 ? '提前' : '延后'} ${Math.abs(dayDelta)} 天`
                : ''}
              。
            </p>
          )}
        </div>
      ) : (
        <div className="mt-3 space-y-1.5">
          <CompareRow
            label="净资产"
            current={`$${Math.round(current.netWorth).toLocaleString()} / 目标 $${Math.round(current.targetNetWorth).toLocaleString()}`}
            best={null}
            highlight={current.netWorth >= current.targetNetWorth ? 'good' : 'neutral'}
          />
          <CompareRow
            label="店铺等级"
            current={`Lv.${current.shopLevel} / Lv.${current.targetShopLevel}`}
            best={null}
            highlight={current.shopLevel >= current.targetShopLevel ? 'good' : 'neutral'}
          />
          <CompareRow label="经营天数" current={`${current.day} 天 / 期限 ${current.goalDay} 天`} best={null} />
          <CompareRow label="终局评级" current={current.grade || '—'} best={null} />
          {victory && best && (
            <p className="pt-1 text-[11px] text-slate-400">
              {result.firstClear ? '这是这套配置的第一次通关纪录；下一局会拿它当比较基准。' : sameRun ? '本局成绩已在刚才记入最佳纪录。' : ''}
            </p>
          )}
        </div>
      )}

      <div className="mt-4 border-t border-slate-700/60 pt-3">
        <p className="text-xs font-semibold text-slate-200">🎯 下一局可以试试</p>
        <ul className="mt-2 space-y-1.5">
          {availableModifiers.map((mod) => (
            <li key={mod.id} className="rounded-lg border border-slate-700/60 bg-slate-900/40 px-2.5 py-2">
              <p className="text-xs font-medium text-teal-200">{mod.label}</p>
              <p className="mt-0.5 text-[11px] leading-relaxed text-slate-400">{mod.description}</p>
            </li>
          ))}
          {unavailableModifiers.map((mod) => (
            <li key={mod.id} className="rounded-lg border border-slate-800/60 bg-slate-900/20 px-2.5 py-1.5 opacity-60">
              <p className="text-[11px] font-medium text-slate-400">{mod.label}</p>
              <p className="mt-0.5 text-[10px] text-slate-500">{mod.reason ?? mod.description}</p>
            </li>
          ))}
        </ul>
      </div>

      {onRestart && (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button
            onClick={onRestart}
            className="rounded-lg bg-amber-600 hover:bg-amber-500 px-4 py-2 text-xs font-medium text-white transition-colors cursor-pointer"
          >
            🔁 用这套配置再来一局
          </button>
          <span className="text-[10px] text-slate-500">重玩词条只是目标提示，不会改数值或降低难度。</span>
        </div>
      )}
    </section>
  );
};
