import React, { useState } from 'react';
import { Panel } from '../ui/Panel';
import { Button } from '../ui/Button';
import { useGameStore } from '../../stores/gameStore';
import { DURATION, MIN_SPEND, getCampaignEstimation } from '../../game/systems/MarketingSystem';
import { isShopOpen } from '../../game/systems/OpeningSystem';
import { getProduct } from '../../game/data/products';
import { getRegionConfig } from '../../game/data/regions';
import { computeUnitEconomics } from '../../game/systems/UnitEconomics';
import { formatGold } from '../../utils/format';
import type { CampaignType } from '../../game/types';

interface Props { onClose: () => void }

const PROMO: { type: CampaignType; label: string; icon: string; desc: string }[] = [
  { type: 'ads', label: '投流广告', icon: '📣', desc: '付费买量，活动期持续带来额外订单' },
  { type: 'social', label: '社媒推广', icon: '📱', desc: '低成本种草，隔日带来订单' },
  { type: 'seo', label: 'SEO 优化', icon: '🔍', desc: '月度订阅，长期提升自然流量' },
];

export const MarketingPanel: React.FC<Props> = ({ onClose }) => {
  const player = useGameStore(s => s.player);
  const campaigns = useGameStore(s => s.campaigns);
  const inventory = useGameStore(s => s.inventory);
  const orders = useGameStore(s => s.orders);
  const gamePhase = useGameStore(s => s.gamePhase);
  const certificates = useGameStore(s => s.certificates);
  const difficultyId = useGameStore(s => s.difficultyId);
  const startCampaign = useGameStore(s => s.startCampaign);
  const cancelCampaign = useGameStore(s => s.cancelCampaign);
  const shopOpen = isShopOpen({ certificates, difficultyId });
  const [spend, setSpend] = useState<Record<string, number>>({ ads: 100, social: 50, seo: 200 });
  const [status, setStatus] = useState<{ ok: boolean; msg: string } | null>(null);

  const handleStart = (type: CampaignType) => {
    const r = startCampaign(type, spend[type] ?? MIN_SPEND[type]);
    setStatus({ ok: r.success, msg: r.message });
  };

  // 计算预估效果（与实际生成共用可售库存口径；未扣除同日其他活动/自然流量占用）
  const getEstimation = (type: CampaignType) => {
    return getCampaignEstimation({ inventory, orders }, type, spend[type] ?? MIN_SPEND[type], shopOpen);
  };

  // 投流不是看成交额，而是看「每件赚多少」：按第一个会被消耗的在售 SKU 估算单件贡献
  const region = getRegionConfig(player.currentRegion);
  const firstListed = inventory.find((it) => {
    const product = getProduct(it.productId);
    return (it.isListed ?? false) && product && (it.quantity ?? 0) > 0;
  });
  const firstProduct = firstListed ? getProduct(firstListed.productId) : undefined;
  const firstPrice = firstListed
    ? (firstListed.sellingPrice ?? firstProduct?.basePrice ?? 0)
    : 0;
  const firstUnitProfit = firstListed && firstProduct
    ? computeUnitEconomics({
        product: firstProduct,
        region,
        sellingPrice: firstPrice,
        unitCost: firstListed.unitCost,
      }).settledGrossProfit
    : 0;

  const ongoingCampaigns = campaigns.filter(c =>
    c.monthly || (c.endedDay === undefined && player.day <= c.startedDay + c.durationDays)
  );
  const completedCampaigns = campaigns
    .filter(c => !c.monthly && (c.endedDay !== undefined || player.day > c.startedDay + c.durationDays))
    .sort((a, b) => (b.endedDay ?? b.startedDay + b.durationDays) - (a.endedDay ?? a.startedDay + a.durationDays));

  return (
    <Panel title="📣 营销中心" onClose={onClose}>
      <h4 className="text-sm text-slate-400 mb-3">🚀 发起营销活动</h4>
      <div className="space-y-3 mb-4">
        {PROMO.map(({ type, label, icon, desc }) => {
          const est = getEstimation(type);
          return (
          <div key={type} className="bg-slate-800/50 rounded-lg p-4">
            <div className="flex items-center justify-between mb-2">
              <p className="text-sm font-medium text-slate-200">{icon} {label}</p>
              <span className="text-[11px] text-slate-500">
                {DURATION[type] >= 999 ? '月度订阅 · 明日起提升自然流量' : `明日起持续 ${DURATION[type]} 天`} · 最低 ${MIN_SPEND[type]}
              </span>
            </div>
            <p className="text-xs text-slate-500 mb-2">{desc}</p>

            {/* 预估效果 */}
            {type === 'seo' ? (
              <div className="mb-3 p-2 bg-slate-900/50 rounded text-center text-xs text-cyan-300">
                自然流量 +20% · 每 30 天自动续费
              </div>
            ) : (
              <div className="grid grid-cols-2 md:grid-cols-4 gap-2 mb-3 p-2 bg-slate-900/50 rounded">
                <div className="text-center">
                  <div className="text-sm font-bold text-cyan-400">{est.estimatedOrders}</div>
                  <div className="text-[10px] text-slate-500">预计订单</div>
                </div>
                <div className="text-center">
                  <div className="text-sm font-bold text-cyan-400">{est.estimatedUnits}</div>
                  <div className="text-[10px] text-slate-500">预计件数</div>
                </div>
                <div className="text-center">
                  <div className="text-sm font-bold text-emerald-400">{formatGold(est.estimatedRevenue)}</div>
                  <div className="text-[10px] text-slate-500">预计下单额</div>
                </div>
                <div className="text-center">
                  <div className={`text-sm font-bold ${est.roi >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                    {est.roi >= 0 ? '+' : ''}{Math.round(est.roi * 100)}%
                  </div>
                  <div className="text-[10px] text-slate-500">下单额 / 投放</div>
                </div>
              </div>
            )}

            {type !== 'seo' && (
              <p className={`mb-3 text-[11px] ${est.estimatedUnits * firstUnitProfit - (spend[type] ?? 0) >= 0 ? 'text-emerald-300' : 'text-rose-300'}`}>
                扣掉货与履约：单件约 {firstUnitProfit >= 0 ? '赚' : '亏'} ${Math.abs(firstUnitProfit).toFixed(2)}
                （{(firstListed && firstProduct?.name) || '当前在售商品'} 按 ${firstPrice.toFixed(2)} 卖），
                这批预估单约 {est.estimatedUnits * firstUnitProfit - (spend[type] ?? 0) >= 0 ? '净赚' : '净亏'}
                ${Math.abs(est.estimatedUnits * firstUnitProfit - (spend[type] ?? 0)).toFixed(2)}
              </p>
            )}

            <div className="flex items-center gap-2">
              <span className="text-xs text-slate-400">投入 $</span>
              <input
                type="number"
                min={MIN_SPEND[type]}
                value={spend[type]}
                onChange={e => setSpend(s => ({ ...s, [type]: Math.max(0, Number(e.target.value) || 0) }))}
                className="w-24 bg-slate-900 border border-slate-700 rounded px-2 py-1 text-sm text-slate-200 focus:outline-none focus:border-purple-500"
              />
              <Button
                variant="primary"
                size="sm"
                disabled={gamePhase !== 'playing' || spend[type] < MIN_SPEND[type]}
                onClick={() => handleStart(type)}
              >
                启动
              </Button>
            </div>
          </div>
          );
        })}
      </div>

      <h4 className="text-sm text-slate-400 mb-3">📋 进行中的活动</h4>
      {ongoingCampaigns.length === 0 ? (
        <p className="text-xs text-slate-500 text-center py-4">暂无进行中的营销活动。</p>
      ) : (
        <div className="space-y-2">
          {ongoingCampaigns.map(c => {
            const elapsed = c.monthly ? 0 : Math.min(c.durationDays, Math.max(0, player.day - c.startedDay));
            const remaining = c.durationDays - elapsed;
            return (
              <div key={c.id} className="flex items-center justify-between p-3 rounded-lg bg-slate-900/50">
                <div>
                  <p className="text-sm text-slate-200">
                    {c.type === 'ads' ? '📣 投流广告' : c.type === 'social' ? '📱 社媒推广' : '🔍 SEO 优化'}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5">投入 {formatGold(c.spend)}</p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    {c.monthly
                      ? '自然流量 +20% · 月度订阅'
                      : `Day ${c.startedDay + 1}–${c.startedDay + c.durationDays} · 已生效 ${elapsed}/${c.durationDays} 天`}
                  </p>
                  {c.type !== 'seo' && (
                    <p className="text-[11px] text-cyan-400 mt-0.5">
                      实际 {c.generatedOrders ?? 0} 单 / {c.generatedUnits ?? 0} 件 · 下单额 {formatGold(c.generatedRevenue ?? 0)}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-cyan-400">
                    {c.monthly ? '月度订阅中' : `剩 ${remaining} 天`}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const r = cancelCampaign(c.id);
                      setStatus({ ok: r.success, msg: r.message });
                    }}
                    className="text-[11px] text-slate-400 underline underline-offset-2 hover:text-amber-300 cursor-pointer"
                  >
                    停止
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {completedCampaigns.length > 0 && (
        <div className="mt-4">
          <h4 className="text-sm text-slate-400 mb-2">最近结束的活动</h4>
          <div className="space-y-2">
            {completedCampaigns.map(c => (
              <div key={c.id} className="p-3 rounded-lg bg-slate-900/30 text-xs text-slate-400">
                <p className="text-slate-300">
                  {c.type === 'ads' ? '📣 投流广告' : '📱 社媒推广'} · Day {c.startedDay + 1}–{c.endedDay ?? c.startedDay + c.durationDays}
                </p>
                <p className="mt-1 text-cyan-400">
                  实际 {c.generatedOrders ?? 0} 单 / {c.generatedUnits ?? 0} 件 · 下单额 {formatGold(c.generatedRevenue ?? 0)}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      <p className="text-xs text-slate-500 mt-4">💡 活动启动后的下一个日结开始生效。广告每天 1 单，投放额每增加 $100 该订单多 1 件；社媒隔日生效。SEO 每月自动扣费并提升自然流量。</p>

      {status && (
        <div className={`mt-3 p-3 rounded-lg text-sm ${status.ok ? 'bg-emerald-600/20 text-emerald-300' : 'bg-red-600/20 text-red-300'}`}>
          {status.msg}
        </div>
      )}
    </Panel>
  );
};
