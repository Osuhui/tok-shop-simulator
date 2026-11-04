import React from 'react';
import { Panel } from '../ui/Panel';
import { ProgressBar } from '../ui/ProgressBar';
import { Button } from '../ui/Button';
import { useGameStore } from '../../stores/gameStore';
import { ONBOARDING_STEPS } from '../onboardingSteps';
import { formatGold, formatDay, formatNumber } from '../../utils/format';
import { REGIONS } from '../../game/data/regions';
import { getProduct } from '../../game/data/products';
import { estimateDaysToNetWorth } from '../../game/engine/projection';
import { getLevelUpRequirement } from '../../game/engine/formulas';
import { isShopOpen, getMissingCerts, getOpeningProgress } from '../../game/systems/OpeningSystem';
import { CERT_DEFINITION_MAP } from '../../game/data/certificates';
import { Tooltip } from '../ui/Tooltip';
import { ClickableCard } from '../ui/ClickableCard';
import { KPI_GLOSSARY, DICTIONARY } from '../../game/data/glossary';
import { useCashToday } from '../../hooks/useCashToday';

interface Props { onClose: () => void }

const OnboardStep: React.FC<{ done: boolean; title: string; hint: string; panel?: string; onNavigate?: (panel: string) => void }> = ({ done, title, hint, panel, onNavigate }) => (
  <ClickableCard
    disabled={done}
    ariaLabel={title}
    onClick={() => panel && onNavigate?.(panel)}
    className={`flex items-center gap-3 p-2.5 rounded-xl transition-all ${
      done ? 'bg-emerald-500/5' : 'bg-slate-800/40 border-l-2 border-purple-500 cursor-pointer hover:bg-slate-800/70'
    }`}
  >
    <span className={`w-6 h-6 rounded-full flex items-center justify-center text-xs shrink-0 ${
      done ? 'bg-emerald-500 text-white shadow-glow-emerald' : 'bg-slate-700 text-slate-400'
    }`}>
      {done ? '✓' : ''}
    </span>
    <div className="flex-1 min-w-0">
      <p className={`text-sm truncate ${done ? 'text-emerald-300/60 line-through' : 'text-slate-200'}`}>{title}</p>
      {!done && <p className="text-[11px] text-slate-500">{hint}</p>}
    </div>
    {!done && panel && <span className="text-[11px] text-purple-400 shrink-0 font-medium">去完成 →</span>}
  </ClickableCard>
);

export const DashboardPanel: React.FC<Props> = ({ onClose }) => {
  const player = useGameStore(s => s.player);
  const orders = useGameStore(s => s.orders);
  const inventory = useGameStore(s => s.inventory);
  const goal = useGameStore(s => s.goal);
  const summary = useCashToday();
  const todayRevenue = summary.orderPayments + summary.otherRevenue;
  const todayExpenses = summary.totalExpenses;
  const todayOrdersCount = useGameStore(s => s.todayOrdersCount);
  const netWorthHistory = useGameStore(s => s.netWorthHistory);
  const certificates = useGameStore(s => s.certificates);
  const difficultyId = useGameStore(s => s.difficultyId);
  const activeChainId = useGameStore(s => s.activeChainId);
  const applyAllOpeningCerts = useGameStore(s => s.applyAllOpeningCerts);
  const setActivePanel = useGameStore(s => s.setActivePanel);

  const pendingOrders = orders.filter(o => o.status === 'pending').length;
  const shippedOrders = orders.filter(o => o.status === 'shipped' || o.status === 'inTransit').length;
  const region = REGIONS[player.currentRegion];

  const invValue = inventory.reduce((sum, it) => sum + (getProduct(it.productId)?.cost ?? 0) * it.quantity, 0);
  const loans = useGameStore(s => s.loans);
  const debt = loans.reduce((sum, l) => sum + l.repayAmount, 0);
  const netWorth = Math.round((player.gold + invValue - debt) * 100) / 100;

  const dailyProfit = todayRevenue - todayExpenses;
  const profitTrend = dailyProfit > 0 ? '↑' : dailyProfit < 0 ? '↓' : '→';

  // Onboarding
  const hasStock = inventory.some(i => i.quantity > 0);
  const hasOrder = orders.length > 0;
  const hasShipped = orders.some(o => o.status !== 'pending');
  const hasUpgraded = player.shopLevel >= 2;
  const unlistedCount = inventory.filter(i => i.quantity > 0 && !(i.isListed ?? false)).length;
  const allListed = inventory.filter(i => i.quantity > 0).every(i => i.isListed ?? false);
  const doneById: Record<string, boolean> = { stock: hasStock, list: allListed, order: hasOrder, ship: hasShipped, upgrade: hasUpgraded };
  const steps = ONBOARDING_STEPS
    .filter(s => s.id !== 'list' || unlistedCount > 0) // 上架步骤仅在存在未上架库存时出现
    .map(s => ({ ...s, done: doneById[s.id] }));

  // 筹备开业（难度开业封锁）：派生值随 certificates/difficultyId 订阅变化重算
  const latest = { ...useGameStore.getState(), certificates, difficultyId };
  const shopOpen = isShopOpen(latest);
  const missingCerts = getMissingCerts(latest);
  const openingProgress = getOpeningProgress(latest);

  return (
    <Panel title="📊 每日看板" onClose={onClose}>
      {/* KPI 卡片 */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
        <KpiCard label="当前资金" value={formatGold(player.gold)} color="amber" hint={KPI_GLOSSARY['当前资金']} />
        <KpiCard label="今日利润" value={`${profitTrend} ${formatGold(Math.abs(dailyProfit))}`} color={dailyProfit >= 0 ? 'emerald' : 'rose'} hint={KPI_GLOSSARY['今日利润']} />
        <KpiCard label="今日支出" value={formatGold(todayExpenses)} color="slate" hint={KPI_GLOSSARY['今日支出']} />
        <KpiCard label="游戏天数" value={formatDay(player.day)} color="purple" hint={KPI_GLOSSARY['游戏天数']} />
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
        <KpiCard label="待处理订单" value={String(pendingOrders)} color={pendingOrders > 0 ? 'amber' : 'slate'} hint={KPI_GLOSSARY['待处理订单']} />
        <KpiCard label="运输中" value={String(shippedOrders)} color="cyan" hint={KPI_GLOSSARY['运输中']} />
        <KpiCard label="今日新单" value={String(todayOrdersCount)} color="sky" hint={KPI_GLOSSARY['今日新单']} />
        <KpiCard label="累计完成" value={formatNumber(player.totalOrdersCompleted)} color="emerald" hint={KPI_GLOSSARY['累计完成']} />
      </div>

      {/* 经营目标 */}
      {goal && (
        <div className="glass-panel mb-4 bg-gradient-to-r from-emerald-500/3 to-purple-500/3">
          <div className="flex items-center justify-between mb-3">
            <h4 className="text-sm font-bold text-emerald-400">🏁 经营目标</h4>
            <span className="text-xs text-slate-500 font-mono">Day {player.day} / {goal.day}</span>
          </div>
          <div className="grid grid-cols-2 gap-4 mb-3">
            <div>
              <ProgressBar label="店铺等级" value={player.shopLevel} max={goal.shopLevel} display={`Lv.${player.shopLevel} / ${goal.shopLevel}`} color="#a855f7" glow />
              <div className="mt-2" />
              <ProgressBar label="净资产" value={netWorth} max={goal.netWorth} display={`${formatGold(netWorth)} / ${formatGold(goal.netWorth)}`} color="#10b981" glow />
            </div>
            {/* 环形速览 */}
            <div className="flex items-center justify-center gap-4">
              <RingProgress pct={goal.shopLevel > 0 ? player.shopLevel / goal.shopLevel : 0} color="#a855f7" label="等级" />
              <RingProgress pct={goal.netWorth > 0 ? netWorth / goal.netWorth : 0} color="#10b981" label="资产" />
            </div>
          </div>
          {/* 推演 */}
          {netWorthHistory && (() => {
            const eta = estimateDaysToNetWorth(netWorthHistory, goal.netWorth);
            const levelRatio = goal.shopLevel > 0 ? player.shopLevel / goal.shopLevel : 0;
            const worthRatio = goal.netWorth > 0 ? netWorth / goal.netWorth : 0;
            const bottleneck = worthRatio < levelRatio ? '净资产' : '店铺等级';
            const req = getLevelUpRequirement(player.shopLevel);
            const needsRevenue = Math.max(0, req.revenueRequired - player.totalRevenue);
            const needsOrders = Math.max(0, req.ordersRequired - player.totalOrdersCompleted);
            return (
              <div className="mt-3 pt-3 border-t border-slate-700/30 text-xs space-y-1.5">
                <div className="flex items-center justify-between text-slate-400">
                  <span>{eta !== null ? `📈 预计 Day ${player.day + eta} 达标` : '📉 增速不足 — 需更多订单'}</span>
                  <span className="text-amber-400">瓶颈：{bottleneck}</span>
                </div>
                <p className="text-slate-500">
                  下次升级差：营收 {formatGold(needsRevenue)} · 订单 {needsOrders} 单 · 金币 {formatGold(req.goldCost)}
                </p>
              </div>
            );
          })()}
        </div>
      )}

      {/* 筹备开业（normal/hard 需先办证） */}
      {openingProgress.total > 0 && !shopOpen && (
        <div className="glass-panel mb-4 border-rose-500/30">
          <div className="flex items-center justify-between mb-3">
            <h4 className="text-sm font-bold text-rose-300">🔒 筹备开业</h4>
            <span className="text-xs text-slate-500 font-mono">{openingProgress.done} / {openingProgress.total} 证</span>
          </div>
          <ProgressBar
            label="开业证件"
            value={openingProgress.done}
            max={openingProgress.total}
            display={`${openingProgress.done} / ${openingProgress.total}`}
            color="#f43f5e"
            glow
          />
          <p className="text-xs text-slate-400 mt-3">
            办齐 <span className="text-rose-300">{missingCerts.map(id => CERT_DEFINITION_MAP[id].name).join('、')}</span> 后自动开业，
            未开业无法上架与接单。
            {activeChainId === 'OPENING_CHAIN' && ' 跟随剧情弹窗即可一步步办理，也可随时到「办证」面板查看进度。'}
          </p>
          <Button size="sm" variant="primary" className="mt-3" onClick={() => setActivePanel('compliance')}>
            📜 {activeChainId === 'OPENING_CHAIN' ? '查看办证进度' : '去办证'} →
          </Button>
          {missingCerts.length > 0 && (
            <Button size="sm" variant="success" className="mt-3 ml-2" onClick={() => applyAllOpeningCerts()}>
              ⚡ 一键申请开业证件（{missingCerts.length} 项）
            </Button>
          )}
        </div>
      )}

      {/* 新手引导 */}
      {steps.some(s => !s.done) && (
        <div className="glass-panel mb-4 border-purple-500/20">
          <h4 className="text-sm font-bold text-purple-300 mb-3">👋 新手第一步</h4>
          <div className="space-y-1.5">
            {steps.map(s => (
              <OnboardStep key={s.id} done={s.done} title={s.title} hint={s.desc} panel={s.panel}
                onNavigate={(p) => { setActivePanel(p); }} />
            ))}
          </div>
        </div>
      )}

      {/* 区域信息 */}
      <div className="glass-panel">
        <h4 className="text-sm font-bold text-slate-400 mb-3">📌 {region.nameCN} · 市场概况</h4>
        <div className="grid grid-cols-2 gap-3 text-sm">
          <InfoRow label="合规难度" value={'⭐'.repeat(region.complianceDifficulty)} />
          <InfoRow label="客单价" value={`$${region.customerPriceRange[0]} – $${region.customerPriceRange[1]}`} />
          <InfoRow label="回款周期" value={`${region.paymentCycle} 天`} />
          <InfoRow label="物流时效" value={`${region.logisticsSpeed} 天`} />
        </div>
      </div>

      {/* 新手词典：把最易卡住零基础玩家的概念翻译成大白话 */}
      <div className="glass-panel">
        <h4 className="text-sm font-bold text-indigo-300 mb-3">📖 新手词典</h4>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2">
          {DICTIONARY.map(d => (
            <div key={d.term} className="text-xs">
              <span className="text-indigo-200 font-semibold">{d.term}</span>
              <p className="text-slate-400 leading-relaxed mt-0.5">{d.plain}</p>
            </div>
          ))}
        </div>
      </div>
    </Panel>
  );
};

// ---- 子组件 ----

const KpiCard: React.FC<{ label: string; value: string; color: string; hint?: string }> = ({ label, value, color, hint }) => {
  const colorMap: Record<string, string> = {
    amber: 'text-amber-400', emerald: 'text-emerald-400', rose: 'text-rose-400',
    purple: 'text-purple-400', cyan: 'text-cyan-400', sky: 'text-sky-400', slate: 'text-slate-400',
  };
  return (
    <div className="glass p-3 text-center">
      <p className="text-xs text-slate-500 mb-1 flex items-center justify-center gap-1">
        {hint ? (
          <Tooltip content={hint} widthClass="w-56">
            <span className="cursor-help underline decoration-dotted decoration-slate-600">{label} <span className="text-slate-600">ⓘ</span></span>
          </Tooltip>
        ) : label}
      </p>
      <p className={`text-lg font-bold font-mono tabular-nums ${colorMap[color] ?? 'text-slate-200'}`}>{value}</p>
    </div>
  );
};

const RingProgress: React.FC<{ pct: number; color: string; label: string }> = ({ pct, color, label }) => {
  const r = 28; const circ = 2 * Math.PI * r;
  const clamped = Math.max(0, Math.min(1, pct));
  return (
    <div className="flex flex-col items-center gap-1">
      <svg width="72" height="72" viewBox="0 0 72 72">
        <circle cx="36" cy="36" r={r} fill="none" stroke="#1e293b" strokeWidth="6" />
        <circle cx="36" cy="36" r={r} fill="none" stroke={color} strokeWidth="5"
          strokeDasharray={circ} strokeDashoffset={circ * (1 - clamped)}
          strokeLinecap="round" transform="rotate(-90 36 36)"
          style={{ transition: 'stroke-dashoffset 0.8s ease-out', filter: `drop-shadow(0 0 4px ${color}40)` }}
        />
        <text x="36" y="40" textAnchor="middle" fill="#f1f5f9" fontSize="14" fontWeight="bold" fontFamily="JetBrains Mono, monospace">
          {Math.round(clamped * 100)}%
        </text>
      </svg>
      <span className="text-[10px] text-slate-500">{label}</span>
    </div>
  );
};

const InfoRow: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <div><span className="text-slate-500 text-xs">{label}</span><p className="text-slate-300 text-sm">{value}</p></div>
);
