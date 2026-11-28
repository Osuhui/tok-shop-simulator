import React from 'react';
import { Panel } from '../ui/Panel';
import {
  BENCHMARKS,
  BENCHMARK_CATEGORY_LABEL,
  type BenchmarkEntry,
} from '../../game/data/realBenchmarks';

interface Props {
  onClose: () => void;
}

const CATEGORY_ORDER: BenchmarkEntry['category'][] = ['platform', 'cost', 'certificate', 'capital'];

/**
 * 真实参数对照（P0-4）
 * 一屏看清：游戏值 / 行业区间 / 是否简化。简化项用 ⚠️ 明确标出，
 * 避免玩家把"游戏里的乐观数字"当成真实开店预算。
 */
export const BenchmarkPanel: React.FC<Props> = ({ onClose }) => {
  const simplifiedCount = BENCHMARKS.filter((b) => b.simplified).length;

  return (
    <Panel title="📐 真实参数对照表" onClose={onClose}>
      <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 mb-4">
        <p className="text-xs text-amber-300 font-medium">这是沙盘，不是报价单</p>
        <p className="text-[11px] text-slate-400 mt-1 leading-relaxed">
          共 {BENCHMARKS.length} 组关键参数，其中 <span className="text-amber-300">{simplifiedCount} 组</span> 是游戏简化过的（标 ⚠️）。
          真实的跨境比游戏更慢、更贵、更麻烦——尤其是账期、头程、支付费率和认证周期。
        </p>
      </div>

      <div className="space-y-4">
        {CATEGORY_ORDER.map((category) => {
          const rows = BENCHMARKS.filter((b) => b.category === category);
          if (rows.length === 0) return null;
          return (
            <section key={category}>
              <h4 className="text-xs font-bold text-slate-400 mb-2">{BENCHMARK_CATEGORY_LABEL[category]}</h4>
              <div className="space-y-1.5">
                {rows.map((row) => (
                  <div
                    key={row.key}
                    className={`rounded-xl border p-2.5 ${
                      row.simplified
                        ? 'border-amber-500/30 bg-amber-500/5'
                        : 'border-slate-700/40 bg-slate-800/30'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-slate-200">{row.label}</span>
                      <span
                        className={`text-[10px] px-1.5 py-0.5 rounded shrink-0 ${
                          row.simplified
                            ? 'bg-amber-500/20 text-amber-300'
                            : 'bg-emerald-500/20 text-emerald-300'
                        }`}
                      >
                        {row.simplified ? '⚠️ 已简化' : '✓ 接近真实'}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2 mt-1.5">
                      <div>
                        <p className="text-[10px] text-slate-500">游戏值</p>
                        <p className="text-[11px] text-slate-300">{row.gameValue}</p>
                      </div>
                      <div>
                        <p className="text-[10px] text-slate-500">行业区间</p>
                        <p className="text-[11px] text-cyan-300">{row.industryRange}</p>
                      </div>
                    </div>
                    <p className="text-[10px] text-slate-500 mt-1.5 leading-relaxed">{row.note}</p>
                  </div>
                ))}
              </div>
            </section>
          );
        })}
      </div>

      <p className="text-[10px] text-slate-600 mt-4 leading-relaxed">
        数据为 2025–2026 年公开行业资料与卖家实践的常见区间，只用于建立数量级直觉。
        真实费用随平台、类目、国家、时效剧烈波动，请以平台后台与当地法规为准。
      </p>
    </Panel>
  );
};

/** 内联小标签：挂在关键数字旁边，点开可在对照表里查（父级负责跳转） */
export const BenchmarkTag: React.FC<{ entry: BenchmarkEntry; onOpen?: () => void }> = ({ entry, onOpen }) => (
  <button
    type="button"
    onClick={onOpen}
    title={`游戏值：${entry.gameValue}\n行业区间：${entry.industryRange}\n${entry.note}`}
    className={`inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded cursor-help ${
      entry.simplified ? 'bg-amber-500/15 text-amber-300' : 'bg-emerald-500/15 text-emerald-300'
    }`}
  >
    {entry.simplified ? '⚠️' : '✓'}
    <span>{entry.simplified ? '简化' : '接近真实'}</span>
  </button>
);
