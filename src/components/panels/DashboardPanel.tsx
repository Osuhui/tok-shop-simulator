import React from 'react';
import { Panel } from '../ui/Panel';
import { useGameStore } from '../../stores/gameStore';
import { useCashToday } from '../../hooks/useCashToday';
import { ONBOARDING_STEPS } from '../onboardingSteps';
import { formatGold, formatDay, formatNumber } from '../../utils/format';
import { REGIONS } from '../../game/data/regions';
import { getProduct } from '../../game/data/products';
import { KPI_GLOSSARY } from '../../game/data/glossary';
import { KpiCard, OnboardStep } from './dashboard/widgets';
import { GoalCard } from './dashboard/GoalCard';
import { OpeningCard } from './dashboard/OpeningCard';
import { RegionCard, DictionaryCard } from './dashboard/InfoCards';

interface Props {
  onClose: () => void;
}

export const DashboardPanel: React.FC<Props> = ({ onClose }) => {
  const player = useGameStore((s) => s.player);
  const orders = useGameStore((s) => s.orders);
  const inventory = useGameStore((s) => s.inventory);
  const loans = useGameStore((s) => s.loans);
  const goal = useGameStore((s) => s.goal);
  const todayOrdersCount = useGameStore((s) => s.todayOrdersCount);
  const netWorthHistory = useGameStore((s) => s.netWorthHistory);
  const certificates = useGameStore((s) => s.certificates);
  const difficultyId = useGameStore((s) => s.difficultyId);
  const activeChainId = useGameStore((s) => s.activeChainId);
  const applyAllOpeningCerts = useGameStore((s) => s.applyAllOpeningCerts);
  const setActivePanel = useGameStore((s) => s.setActivePanel);
  const summary = useCashToday();

  const todayRevenue = summary.orderPayments + summary.otherRevenue;
  const todayExpenses = summary.totalExpenses;
  const dailyProfit = todayRevenue - todayExpenses;

  const pendingOrders = orders.filter((o) => o.status === 'pending').length;
  const shippedOrders = orders.filter((o) => o.status === 'shipped' || o.status === 'inTransit').length;
  const region = REGIONS[player.currentRegion];

  const invValue = inventory.reduce((sum, it) => {
    // 使用库存售价（可变现价值），而非成本价
    const product = getProduct(it.productId);
    const sellingPrice = it.sellingPrice ?? product?.basePrice ?? 0;
    return sum + sellingPrice * it.quantity;
  }, 0);
  const debt = loans.reduce((sum, l) => sum + l.repayAmount, 0);
  const netWorth = Math.round((player.gold + invValue - debt) * 100) / 100;

  const unlistedCount = inventory.filter((i) => i.quantity > 0 && !(i.isListed ?? false)).length;
  const doneById: Record<string, boolean> = {
    stock: inventory.some((i) => i.quantity > 0),
    list: inventory.filter((i) => i.quantity > 0).every((i) => i.isListed ?? false),
    order: orders.length > 0,
    ship: orders.some((o) => o.status !== 'pending'),
    upgrade: player.shopLevel >= 2,
  };
  const steps = ONBOARDING_STEPS
    .filter((s) => s.id !== 'list' || unlistedCount > 0) // 上架步骤仅在存在未上架库存时出现
    .map((s) => ({ ...s, done: doneById[s.id] }));

  return (
    <Panel title="📊 每日看板" onClose={onClose}>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
        <KpiCard label="当前资金" value={formatGold(player.gold)} color="amber" hint={KPI_GLOSSARY['当前资金']} />
        <KpiCard
          label="今日利润"
          value={`${dailyProfit > 0 ? '↑' : dailyProfit < 0 ? '↓' : '→'} ${formatGold(Math.abs(dailyProfit))}`}
          color={dailyProfit >= 0 ? 'emerald' : 'rose'}
          hint={KPI_GLOSSARY['今日利润']}
        />
        <KpiCard label="今日支出" value={formatGold(todayExpenses)} color="slate" hint={KPI_GLOSSARY['今日支出']} />
        <KpiCard label="游戏天数" value={formatDay(player.day)} color="purple" hint={KPI_GLOSSARY['游戏天数']} />
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
        <KpiCard
          label="待处理订单"
          value={String(pendingOrders)}
          color={pendingOrders > 0 ? 'amber' : 'slate'}
          hint={KPI_GLOSSARY['待处理订单']}
        />
        <KpiCard label="运输中" value={String(shippedOrders)} color="cyan" hint={KPI_GLOSSARY['运输中']} />
        <KpiCard label="今日新单" value={String(todayOrdersCount)} color="sky" hint={KPI_GLOSSARY['今日新单']} />
        <KpiCard
          label="累计完成"
          value={formatNumber(player.totalOrdersCompleted)}
          color="emerald"
          hint={KPI_GLOSSARY['累计完成']}
        />
      </div>

      {goal && (
        <GoalCard player={player} goal={goal} netWorth={netWorth} netWorthHistory={netWorthHistory} />
      )}

      <OpeningCard
        certificates={certificates}
        difficultyId={difficultyId}
        activeChainId={activeChainId}
        onOpenCompliance={() => setActivePanel('compliance')}
        onApplyAll={applyAllOpeningCerts}
      />

      {steps.some((s) => !s.done) && (
        <div className="glass-panel mb-4 border-purple-500/20">
          <h4 className="text-sm font-bold text-purple-300 mb-3">👋 新手第一步</h4>
          <div className="space-y-1.5">
            {steps.map((s) => (
              <OnboardStep
                key={s.id}
                done={s.done}
                title={s.title}
                hint={s.desc}
                panel={s.panel}
                onNavigate={(p) => setActivePanel(p)}
              />
            ))}
          </div>
        </div>
      )}

      <RegionCard region={region} />
      <DictionaryCard />
    </Panel>
  );
};
