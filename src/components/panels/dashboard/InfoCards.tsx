import React from 'react';
import { InfoRow } from './widgets';
import type { RegionConfig } from '../../../game/types';
import { DICTIONARY } from '../../../game/data/glossary';

/** 当前市场概况 */
export const RegionCard: React.FC<{ region: RegionConfig }> = ({ region }) => (
  <div className="glass-panel">
    <h4 className="text-sm font-bold text-slate-400 mb-3">📌 {region.nameCN} · 市场概况</h4>
    <div className="grid grid-cols-2 gap-3 text-sm">
      <InfoRow label="合规难度" value={'⭐'.repeat(region.complianceDifficulty)} />
      <InfoRow label="客单价" value={`$${region.customerPriceRange[0]} – $${region.customerPriceRange[1]}`} />
      <InfoRow label="回款周期" value={`${region.paymentCycle} 天`} />
      <InfoRow label="物流时效" value={`${region.logisticsSpeed} 天`} />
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
