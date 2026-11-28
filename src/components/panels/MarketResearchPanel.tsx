import React, { useState } from 'react';
import { Panel } from '../ui/Panel';
import { Button } from '../ui/Button';
import { useGameStore } from '../../stores/gameStore';
import { seasonForDay, SEASONS } from '../../game/data/seasonConfig';
import type { ProductCategory } from '../../game/types';

interface Props {
  onClose: () => void;
}

const RESEARCH_TYPES = [
  {
    type: 'trend_forecast' as const,
    name: '趋势预测',
    icon: '📈',
    description: '预测下一季热门品类，获得采购成本 -10% 增益',
    cost: 500,
    buff: '采购成本 -10%',
  },
  {
    type: 'competitor_analysis' as const,
    name: '竞品分析',
    icon: '🔍',
    description: '分析竞品薄弱品类，获得自然流量 +15% 增益',
    cost: 800,
    buff: '自然流量 +15%',
  },
  {
    type: 'customer_preference' as const,
    name: '顾客偏好',
    icon: '💡',
    description: '洞察顾客需求强度，获得成交转化率 +20% 增益',
    cost: 600,
    buff: '转化率 +20%',
  },
];

const CATEGORY_NAMES: Record<ProductCategory, string> = {
  electronics: '电子产品',
  fashion: '时尚服饰',
  beauty: '美妆护肤',
  home: '家居用品',
  toys: '玩具',
  snacks: '零食',
  accessories: '配饰',
  sports: '运动户外',
  pets: '宠物用品',
};

export const MarketResearchPanel: React.FC<Props> = ({ onClose }) => {
  const marketInsights = useGameStore(s => s.marketInsights);
  const insightBuffs = useGameStore(s => s.insightBuffs);
  const conductResearch = useGameStore(s => s.conductResearch);
  const currentDay = useGameStore(s => s.player.day);
  const shopLevel = useGameStore(s => s.player.shopLevel);
  const gold = useGameStore(s => s.player.gold);
  const [researching, setResearching] = useState<string | null>(null);

  const currentSeason = seasonForDay(currentDay);
  const nextSeason = SEASONS[(currentSeason.index + 1) % SEASONS.length];

  const activeBuffs = insightBuffs.filter(
    b => currentDay >= b.startedDay && currentDay < b.expiresDay
  );

  const recentInsights = marketInsights
    .filter(i => currentDay - i.discoveredDay < 30)
    .sort((a, b) => b.discoveredDay - a.discoveredDay)
    .slice(0, 5);

  const handleResearch = (type: 'trend_forecast' | 'competitor_analysis' | 'customer_preference') => {
    setResearching(type);
    conductResearch(type);
    setResearching(null);
  };

  const getCooldownDays = (type: string): number => {
    const lastResearch = marketInsights
      .filter(i => i.type === type)
      .sort((a, b) => b.discoveredDay - a.discoveredDay)[0];

    if (!lastResearch) return 0;
    const daysSince = currentDay - lastResearch.discoveredDay;
    return Math.max(0, 7 - daysSince);
  };

  if (shopLevel < 3) {
    return (
      <Panel title="📊 市场研究" onClose={onClose}>
        <div className="text-center py-12">
          <p className="text-4xl mb-4">🔒</p>
          <p className="text-slate-400">市场研究功能需要店铺等级 Lv.3 解锁</p>
          <p className="text-sm text-slate-500 mt-2">当前等级: Lv.{shopLevel}</p>
        </div>
      </Panel>
    );
  }

  return (
    <Panel title="📊 市场研究" onClose={onClose}>
      <div className="space-y-6">
        {/* 当前季节信息 */}
        <div className="rounded-lg border border-slate-700 bg-slate-800/30 p-4">
          <h4 className="text-sm font-medium text-slate-300 mb-2">📅 当前季节: {currentSeason.name}</h4>
          <p className="text-xs text-slate-400 mb-2">
            热门品类: {currentSeason.hotCategories.map(c => CATEGORY_NAMES[c]).join('、')}
          </p>
          <p className="text-xs text-slate-500">
            需求系数: ×{currentSeason.demandMultiplier.toFixed(2)} · 距离下一季 {30 - (currentDay % 30)} 天
          </p>
          <p className="text-xs text-slate-500 mt-1">
            下一季（{nextSeason.name}）热门品类: {nextSeason.hotCategories.map(c => CATEGORY_NAMES[c]).join('、')} · 需求系数 ×{nextSeason.demandMultiplier.toFixed(2)}
          </p>
        </div>

        {/* 活跃增益 */}
        {activeBuffs.length > 0 && (
          <div className="rounded-lg border border-emerald-700 bg-emerald-500/10 p-4">
            <h4 className="text-sm font-medium text-emerald-300 mb-2">✨ 活跃增益效果</h4>
            <div className="space-y-1">
              {activeBuffs.map(buff => {
                const daysLeft = buff.expiresDay - currentDay;
                const buffNames = {
                  sourcing_discount: '采购成本 -10%',
                  traffic_boost: '自然流量 +15%',
                  conversion_rate: '成交转化率 +20%',
                };
                return (
                  <p key={buff.id} className="text-xs text-emerald-200">
                    • {buffNames[buff.type]} · 剩余 {daysLeft} 天
                  </p>
                );
              })}
            </div>
          </div>
        )}

        {/* 研究选项 */}
        <div>
          <h4 className="text-sm font-medium text-slate-300 mb-3">🔬 选择研究类型</h4>
          <div className="space-y-3">
            {RESEARCH_TYPES.map(research => {
              const cooldown = getCooldownDays(research.type);
              const canAfford = gold >= research.cost;
              const isAvailable = cooldown === 0 && canAfford;

              return (
                <div
                  key={research.type}
                  className={`rounded-lg border p-4 ${
                    isAvailable
                      ? 'border-purple-700 bg-purple-500/10'
                      : 'border-slate-700 bg-slate-800/30 opacity-60'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex-1">
                      <div className="flex items-center gap-2 mb-1">
                        <span className="text-lg">{research.icon}</span>
                        <h5 className="text-sm font-medium text-slate-200">{research.name}</h5>
                      </div>
                      <p className="text-xs text-slate-400 mb-2">{research.description}</p>
                      <div className="flex items-center gap-3 text-xs">
                        <span className="text-amber-400">💰 ${research.cost}</span>
                        <span className="text-emerald-400">🎁 {research.buff}</span>
                        {cooldown > 0 && (
                          <span className="text-slate-500">⏳ 冷却 {cooldown} 天</span>
                        )}
                      </div>
                    </div>
                    <Button
                      size="sm"
                      variant="primary"
                      disabled={!isAvailable || researching !== null}
                      onClick={() => handleResearch(research.type)}
                    >
                      {researching === research.type ? '研究中...' : '开始研究'}
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* 最近研究结果 */}
        {recentInsights.length > 0 && (
          <div>
            <h4 className="text-sm font-medium text-slate-300 mb-3">📋 最近研究结果</h4>
            <div className="space-y-2">
              {recentInsights.map(insight => {
                const daysAgo = currentDay - insight.discoveredDay;
                const expiresIn = insight.expiresDay - currentDay;

                return (
                  <div key={insight.id} className="rounded border border-slate-700 bg-slate-800/30 p-3">
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-xs font-medium text-slate-300">
                        {RESEARCH_TYPES.find(r => r.type === insight.type)?.name}
                      </span>
                      <span className="text-[10px] text-slate-500">
                        {daysAgo} 天前 · {expiresIn} 天后过期
                      </span>
                    </div>
                    {insight.type === 'trend_forecast' && insight.data.upcomingHotCategories && (
                      <p className="text-xs text-slate-400">
                        下季热门: {insight.data.upcomingHotCategories.map(c => CATEGORY_NAMES[c]).join('、')}
                      </p>
                    )}
                    {insight.type === 'competitor_analysis' && insight.data.competitorWeakness && (
                      <p className="text-xs text-slate-400">
                        竞品薄弱: {insight.data.competitorWeakness.map(c => CATEGORY_NAMES[c]).join('、')}
                      </p>
                    )}
                    {insight.type === 'customer_preference' && insight.data.customerDemand && (
                      <div className="text-xs text-slate-400 space-y-0.5">
                        {Object.entries(insight.data.customerDemand)
                          .sort(([, a], [, b]) => b - a)
                          .slice(0, 3)
                          .map(([cat, demand]) => (
                            <p key={cat}>
                              {CATEGORY_NAMES[cat as ProductCategory]}: 需求强度 {(demand * 100).toFixed(0)}%
                            </p>
                          ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* 提示信息 */}
        <div className="rounded-lg border border-slate-700 bg-slate-800/20 p-3">
          <p className="text-xs text-slate-500">
            💡 提示: 市场研究可以帮助您更好地了解市场趋势和顾客需求，获得临时增益效果。每种研究有 7 天冷却时间。
          </p>
        </div>
      </div>
    </Panel>
  );
};
