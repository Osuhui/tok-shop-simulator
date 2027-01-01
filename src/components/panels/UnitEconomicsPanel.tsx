import React, { useEffect, useMemo, useState } from 'react';
import { Panel } from '../ui/Panel';
import { useGameStore } from '../../stores/gameStore';
import { getProduct } from '../../game/data/products';
import { getRegionConfig } from '../../game/data/regions';
import { calculateDailyFixedCost, getSellingPriceRange } from '../../game/engine/formulas';
import { getActiveRuleMults } from '../../game/engine/StoryDirector';
import { round2 } from '../../game/engine/cash';
import {
  computeUnitEconomics,
  describePriceHealth,
  PAYMENT_FEE_RATE,
  suggestProfitableSellingPrice,
} from '../../game/systems/UnitEconomics';
import { shippingMultiplier } from '../../game/systems/CarriersSystem';
import { TutorialInlineTip } from '../story/TutorialInlineTip';
import { formatGold } from '../../utils/format';
import { track } from '../../utils/telemetry';
import type { InventoryItem } from '../../game/types';

interface Props {
  onClose: () => void;
}

function useDailyFixedCost(): number {
  const player = useGameStore((s) => s.player);
  const employees = useGameStore((s) => s.employees);
  const inventory = useGameStore((s) => s.inventory);
  return calculateDailyFixedCost(
    { player, employees, inventory },
    getActiveRuleMults(useGameStore.getState()).costMult.operating,
  );
}

export const UnitEconomicsPanel: React.FC<Props> = ({ onClose }) => {
  const inventory = useGameStore((s) => s.inventory);
  const player = useGameStore((s) => s.player);
  const carrierId = useGameStore((s) => s.carrierId);
  const employees = useGameStore((s) => s.employees);
  const updateSellingPrice = useGameStore((s) => s.updateSellingPrice);
  const setActivePanel = useGameStore((s) => s.setActivePanel);
  const dailyFixedCost = useDailyFixedCost();
  const [channel, setChannel] = useState<'organic' | 'influencer'>('organic');
  const customerServiceCount = employees.filter((employee) => employee.role === 'cs').length;
  const influencerCommissionRate = channel === 'influencer' ? 0.15 : 0;

  const skus = useMemo(
    () => inventory.filter((i) => i.quantity > 0 || i.inboundQuantity > 0),
    [inventory],
  );

  const [selectedKey, setSelectedKey] = useState<string | null>(skus[0] ? skuKey(skus[0]) : null);
  const selected = skus.find((i) => skuKey(i) === selectedKey) ?? skus[0] ?? null;

  // 试算价：默认取该 SKU 当前售价（未定价时取可盈利建议价）
  const suggestedPrice = selected ? (() => {
    const p = getProduct(selected.productId);
    return p
      ? suggestProfitableSellingPrice(p, player.currentRegion, player.healthScore, { unitCost: selected.unitCost })
      : null;
  })() : null;
  const defaultPrice = selected
    ? (selected.sellingPrice ?? suggestedPrice?.price ?? 0)
    : 0;
  const [trialPrice, setTrialPrice] = useState<number>(defaultPrice);
  const [baselinePrice, setBaselinePrice] = useState<number>(defaultPrice);

  // 切换 SKU 时重置试算价
  useEffect(() => {
    setTrialPrice(defaultPrice);
    setBaselinePrice(defaultPrice);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedKey]);

  useEffect(() => {
    track('unit_econ_open', useGameStore.getState().player.day, { skuId: selected?.productId ?? 'none' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const region = getRegionConfig(player.currentRegion);
  const product = selected ? getProduct(selected.productId) : undefined;
  const priceRange = product ? getSellingPriceRange(product, player.currentRegion) : null;
  const mult = shippingMultiplier({ carrierId }, player.day);

  const result = useMemo(() => {
    if (!product || !selected) return null;
    return computeUnitEconomics({
      product,
      region,
      sellingPrice: trialPrice,
      shippingMultiplier: mult,
      dailyFixedCost,
      unitCost: selected.unitCost,
      customerServiceCount,
      influencerCommissionRate,
    });
  }, [product, selected, region, trialPrice, mult, dailyFixedCost, customerServiceCount, influencerCommissionRate]);

  const savedResult = useMemo(() => {
    if (!product || !selected) return null;
    return computeUnitEconomics({
      product,
      region,
      sellingPrice: baselinePrice,
      shippingMultiplier: mult,
      dailyFixedCost,
      unitCost: selected.unitCost,
      customerServiceCount,
      influencerCommissionRate,
    });
  }, [product, selected, region, baselinePrice, mult, dailyFixedCost, customerServiceCount, influencerCommissionRate]);

  const health = result ? describePriceHealth(result) : null;
  const priceChanged = Math.abs(trialPrice - baselinePrice) > 0.009;

  const handleSavePrice = () => {
    if (!selected || !priceRange) return;
    const nextPrice = round2(trialPrice);
    const result = updateSellingPrice(selected.productId, selected.warehouseType, nextPrice);
    if (!result.success) return;
    setBaselinePrice(nextPrice);
    track('unit_econ_price_change', player.day, {
      skuId: selected.productId,
      from: baselinePrice,
      to: nextPrice,
    });
  };

  if (!selected || !product || !result || !savedResult || !priceRange) {
    return (
      <Panel title="🧮 单位经济卡" onClose={onClose}>
        <p className="text-sm text-slate-400">仓库里还没有商品。先去「选品」进一批货，再来算这一单赚不赚。</p>
        <button
          onClick={() => setActivePanel('sourcing')}
          className="mt-3 w-full bg-purple-600 hover:bg-purple-700 text-white text-sm py-2 rounded-lg cursor-pointer"
        >
          去选品 →
        </button>
      </Panel>
    );
  }

  return (
    <Panel title="🧮 单位经济卡：这一单到底赚多少" onClose={onClose}>
      <TutorialInlineTip panel="unitEconomics" />
      {/* SKU 选择 */}
      <div className="flex flex-wrap gap-1.5 mb-4">
        {skus.map((item) => {
          const p = getProduct(item.productId);
          return (
            <button
              key={skuKey(item)}
              onClick={() => setSelectedKey(skuKey(item))}
              className={`px-2.5 py-1.5 rounded-lg text-xs transition-colors cursor-pointer ${
                selectedKey === skuKey(item)
                  ? 'bg-purple-600 text-white'
                  : 'bg-slate-800 text-slate-400 hover:bg-slate-700'
              }`}
            >
              {p?.name ?? item.productId}
              <span className="text-[10px] opacity-70 ml-1">×{item.quantity}</span>
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-2 mb-3">
        <span className="text-[11px] text-slate-500">订单渠道</span>
        <button
          onClick={() => setChannel('organic')}
          className={`px-2.5 py-1 rounded-lg text-xs cursor-pointer ${channel === 'organic' ? 'bg-cyan-600 text-white' : 'bg-slate-800 text-slate-400'}`}
        >
          自然订单
        </button>
        <button
          onClick={() => setChannel('influencer')}
          className={`px-2.5 py-1 rounded-lg text-xs cursor-pointer ${channel === 'influencer' ? 'bg-purple-600 text-white' : 'bg-slate-800 text-slate-400'}`}
        >
          达人订单（佣金 15%）
        </button>
        <span className="ml-auto text-[11px] text-slate-400">
          此价位自然需求约为市场价 ×{result.priceDemandMultiplier.toFixed(2)}
        </span>
      </div>

      {/* 三个核心数字必须在同一屏 */}
      <div className="grid grid-cols-3 gap-2 mb-4">
        <BigNumber
          label="保守毛利"
          value={formatGold(result.grossProfit)}
          tone={result.grossProfit >= 0 ? 'emerald' : 'rose'}
          hint={`毛利率 ${(result.grossMargin * 100).toFixed(1)}%（含≈项）`}
        />
        <BigNumber
          label="保本价"
          value={formatGold(result.breakEvenPrice)}
          tone={trialPrice >= result.breakEvenPrice ? 'emerald' : 'rose'}
          hint={
            trialPrice >= result.breakEvenPrice
              ? `真实保本价 ≈${formatGold(result.realBreakEvenPrice)}`
              : `真实保本价 ≈${formatGold(result.realBreakEvenPrice)}（还差 ${formatGold(result.realBreakEvenPrice - trialPrice)}）`
          }
        />
        <BigNumber
          label="日平衡单量"
          value={
            Number.isFinite(result.breakEvenDailyOrders) ? `${result.breakEvenDailyOrders} 单` : '无法平衡'
          }
          tone="sky"
          hint={`日固定成本 ${formatGold(dailyFixedCost)}`}
        />
      </div>

      {health && (
        <p
          className={`text-xs mb-4 px-3 py-2 rounded-lg ${
            health.level === 'good'
              ? 'bg-emerald-500/10 text-emerald-300'
              : health.level === 'thin'
                ? 'bg-amber-500/10 text-amber-300'
                : 'bg-rose-500/10 text-rose-300'
          }`}
        >
          {health.text}
        </p>
      )}

      {/* 试算器 */}
      <div className="rounded-xl border border-slate-700/50 bg-slate-800/30 p-3 mb-4">
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs text-slate-400">拖动售价试算（实时联动毛利与保本价）</span>
          <span className="text-sm font-mono tabular-nums text-slate-200">{formatGold(trialPrice)}</span>
        </div>
        <input
          type="range"
          aria-label="试算售价"
          min={Math.max(1, Math.ceil(priceRange.min))}
          max={Math.max(2, Math.floor(priceRange.max))}
          step={1}
          value={Math.round(trialPrice)}
          onChange={(e) => setTrialPrice(Number(e.target.value))}
          className="w-full accent-purple-500 cursor-pointer"
        />
        <div className="flex items-center gap-2 mt-2">
          <span className="text-[10px] text-slate-500">
            允许售价 ${priceRange.min.toFixed(2)}–${priceRange.max.toFixed(2)} · 当前 {formatGold(baselinePrice)}
          </span>
          <button
            onClick={handleSavePrice}
            className="ml-auto bg-purple-600 hover:bg-purple-700 text-white text-xs px-3 py-1.5 rounded-lg cursor-pointer"
          >
            {priceChanged ? `按 ${formatGold(trialPrice)} 上架` : '确认定价'}
          </button>
        </div>
      </div>

      {/* 成本拆解 */}
      <div className="mb-2 flex items-center justify-between">
        <h4 className="text-xs font-bold text-slate-400">成本拆解（单件）</h4>
        <span className="text-[10px] text-slate-600">
          {region.nameCN} · 承运商运费 ×{mult.toFixed(2)} · 汇率/税金另计
        </span>
      </div>
      <div className="rounded-xl border border-slate-700/50 overflow-hidden mb-3">
        <div className="flex items-center justify-between px-3 py-2 bg-emerald-500/10">
          <span className="text-xs text-emerald-300">售价（成交价）</span>
          <span className="text-xs font-mono text-emerald-300">+{formatGold(result.unitPrice)}</span>
        </div>
        {result.lines.map((line) => (
          <div key={line.key} className="flex items-center justify-between px-3 py-1.5 border-t border-slate-800/60">
            <div className="min-w-0">
              <span className="text-xs text-slate-300">
                {line.estimated && <span className="text-amber-400">≈ </span>}
                {line.label}
              </span>
              {line.note && <p className="text-[10px] text-slate-600 truncate">{line.note}</p>}
            </div>
            <span className="text-xs font-mono text-rose-300 shrink-0">−{formatGold(line.amount)}</span>
          </div>
        ))}
        <div className="flex items-center justify-between px-3 py-2 border-t border-slate-700/60 bg-slate-900/60">
          <span className="text-xs text-slate-300">单件毛利</span>
          <span
            className={`text-sm font-mono font-bold ${
              savedResult.grossProfit >= 0 ? 'text-emerald-400' : 'text-rose-400'
            }`}
          >
            {formatGold(result.grossProfit)}
          </span>
        </div>
      </div>

      <div className="rounded-lg bg-slate-800/40 p-3 space-y-1.5">
        <p className="text-[11px] text-slate-400">
          <span className="text-amber-400">≈</span> 项（头程物流、支付通道费{' '}
          {(PAYMENT_FEE_RATE * 100).toFixed(1)}%）目前<span className="text-slate-300">只做估算</span>
          ，还没有进真实结算。
        </p>
        <p className="text-[11px] text-slate-400">
          与游戏结算同口径的单件贡献是{' '}
          <span className="text-emerald-300 font-mono">{formatGold(result.settledGrossProfit)}</span>
          （比卡面高 {formatGold(result.estimatedCost)}，就是上面两个 ≈ 项；财务页按日汇总，不展示单件毛利）。
          现实全成本保本价还要再高一点：
          <span className="text-amber-300 font-mono"> ≈{formatGold(result.realBreakEvenPrice)}</span>。
        </p>
        <p className="text-[11px] text-slate-500">
          已进结算的项：实际采购、平台佣金、尾程运费、退款摊销{channel === 'influencer' ? '、达人佣金' : ''}{region.supportsCOD ? `、COD 拒收 ${(region.codRejectRate * 100).toFixed(0)}%` : ''}。卡面毛利用的是<span className="text-slate-300">保守口径</span>
          （把 ≈ 项也先扣掉），宁可少算利润，也别在真实世界被打脸。
        </p>
      </div>
    </Panel>
  );
};

function skuKey(item: InventoryItem): string {
  return `${item.productId}:${item.warehouseType}`;
}

const TONE: Record<string, string> = {
  emerald: 'text-emerald-400',
  rose: 'text-rose-400',
  sky: 'text-sky-400',
};

const BigNumber: React.FC<{ label: string; value: string; tone: string; hint: string }> = ({
  label,
  value,
  tone,
  hint,
}) => (
  <div className="rounded-xl bg-slate-800/40 p-2.5 text-center">
    <p className="text-[10px] text-slate-500 mb-0.5">{label}</p>
    <p className={`text-base font-bold font-mono tabular-nums ${TONE[tone] ?? 'text-slate-200'}`}>{value}</p>
    <p className="text-[10px] text-slate-600 mt-0.5 truncate">{hint}</p>
  </div>
);
