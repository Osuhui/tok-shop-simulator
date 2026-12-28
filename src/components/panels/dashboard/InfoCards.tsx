import React from 'react';
import { InfoRow } from './widgets';
import type { RegionConfig } from '../../../game/types';
import { DICTIONARY } from '../../../game/data/glossary';
import { BENCHMARK_FLAGS } from '../../../game/data/benchmarkFlags';
import { getRegionChapter } from '../../../game/data/regionChapters';

/** 参数对照内联标记：把"是否简化"挂在数字旁边（P0-4）；点开看完整对照 */
const BenchmarkMark: React.FC<{ keyName: string; onOpen?: () => void }> = ({ keyName, onOpen }) => {
  const flag = BENCHMARK_FLAGS[keyName];
  if (!flag) return null;
  return (
    <button
      type="button"
      onClick={onOpen}
      title={flag.hint}
      className={`ml-1 text-[9px] px-1 py-0.5 rounded cursor-help align-middle ${
        flag.simplified ? 'bg-amber-500/15 text-amber-300' : 'bg-emerald-500/15 text-emerald-300'
      }`}
    >
      {flag.simplified ? '⚠️简化' : '✓真实'}
    </button>
  );
};

/** 当前市场概况 */
export const RegionCard: React.FC<{ region: RegionConfig; onOpenBenchmark?: () => void }> = ({
  region,
  onOpenBenchmark,
}) => {
  const chapter = getRegionChapter(region.id);
  return (
  <div className="glass-panel">
    <h4 className="text-sm font-bold text-slate-400 mb-3">📌 {region.nameCN} · 市场概况</h4>
    <div className="mb-3 rounded-lg border border-cyan-300/15 bg-cyan-300/[0.05] px-3 py-2">
      <p className="text-[11px] font-bold text-cyan-300">{chapter.title}</p>
      <p className="mt-0.5 text-[11px] leading-relaxed text-slate-400">{chapter.lesson}</p>
    </div>
    <div className="grid grid-cols-2 gap-3 text-sm">
      <InfoRow label="合规难度" value={'⭐'.repeat(region.complianceDifficulty)} />
      <InfoRow label="客单价" value={`$${region.customerPriceRange[0]} – $${region.customerPriceRange[1]}`} />
      <div>
        <span className="text-slate-500 text-xs">
          回款周期
          <BenchmarkMark keyName="payment_cycle" onOpen={onOpenBenchmark} />
        </span>
        <p className="text-slate-300 text-sm">{region.paymentCycle} 天</p>
      </div>
      <div>
        <span className="text-slate-500 text-xs">
          平台佣金
          <BenchmarkMark keyName="platform_fee" onOpen={onOpenBenchmark} />
        </span>
        <p className="text-slate-300 text-sm">{(region.platformFeeRate * 100).toFixed(1)}%</p>
      </div>
      <InfoRow label="物流时效" value={`${region.logisticsSpeed} 天`} />
      <div>
        <span className="text-slate-500 text-xs">
          退货率
          <BenchmarkMark keyName="return_rate" onOpen={onOpenBenchmark} />
        </span>
        <p className="text-slate-300 text-sm">{(region.returnRate * 100).toFixed(0)}%</p>
      </div>
    </div>
  </div>
  );
};

/** 参数对照入口卡（P0-4）：让玩家随时能看到"游戏值 vs 真实区间" */
export const BenchmarkCard: React.FC<{ onOpen: () => void }> = ({ onOpen }) => (
  <div className="glass-panel border-amber-500/20">
    <div className="flex items-start justify-between gap-3">
      <div>
        <h4 className="text-sm font-bold text-amber-300">📐 游戏值 vs 真实区间</h4>
        <p className="text-[11px] text-slate-500 mt-0.5">
          佣金、账期、头程、支付费率、认证周期——哪些是简化过的，一表看清。
        </p>
      </div>
      <button
        onClick={onOpen}
        className="shrink-0 bg-amber-600 hover:bg-amber-500 text-white text-[11px] px-2.5 py-1.5 rounded-lg cursor-pointer transition-colors"
      >
        打开对照表
      </button>
    </div>
  </div>
);

/** 新手词典：把最易卡住零基础玩家的概念翻译成大白话 */
export const DictionaryCard: React.FC = () => (
  <div className="glass-panel">
    <h4 className="text-sm font-bold text-indigo-300 mb-3">📖 新手词典</h4>
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2">
      {DICTIONARY.map((d) => (
        <div key={d.term} className="text-xs">
          <span className="text-indigo-200 font-semibold">{d.term}</span>
          <p className="text-slate-400 leading-relaxed mt-0.5">{d.plain}</p>
        </div>
      ))}
    </div>
  </div>
);
