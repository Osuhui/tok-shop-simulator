import React, { useMemo, useState } from 'react';
import { Panel } from '../ui/Panel';
import { useGameStore } from '../../stores/gameStore';
import { useCashToday } from '../../hooks/useCashToday';
import { ONBOARDING_STEPS } from '../onboardingSteps';
import { formatGold, formatDay, formatNumber } from '../../utils/format';
import { REGIONS } from '../../game/data/regions';
import { computeNetWorth } from '../../game/engine/valuation';
import { getIdentityRule } from '../../game/data/identityRules';
import { KPI_GLOSSARY } from '../../game/data/glossary';
import { KpiCard, OnboardStep } from './dashboard/widgets';
import { MainQuestCard } from './dashboard/MainQuestCard';
import { TutorialCard, TutorialDoneCard } from './dashboard/TutorialCard';
import { DayReceiptCard } from './dashboard/DayReceiptCard';
import { deriveTutorial } from '../../game/systems/Tutorial';
import { useUIStore } from '../../stores/uiStore';
import { GoalCard } from './dashboard/GoalCard';
import { OpeningCard } from './dashboard/OpeningCard';
import { RegionCard, DictionaryCard, BenchmarkCard } from './dashboard/InfoCards';
import { deriveMainQuest } from '../../game/systems/MainQuest';
import { Tooltip } from '../ui/Tooltip';
import { summarizeReceivables } from '../../game/systems/Receivables';
import {
  DAILY_LOAN_HEALTH_PENALTY,
  MAX_LOAN_HEALTH_PENALTY,
  getLoanOverdueDays,
  getOverdueLoans,
  getRemainingLoanHealthPenalty,
} from '../../game/systems/LoanSystem';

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
  const tax = useGameStore((s) => s.tax);
  const reviews = useGameStore((s) => s.reviews);
  const mainCategory = useGameStore((s) => s.mainCategory);
  const workflowFlags = useGameStore((s) => s.workflowFlags);
  const cashLedger = useGameStore((s) => s.cashLedger);
  const runId = useGameStore((s) => s.runId);
  const setGameSpeed = useGameStore((s) => s.setGameSpeed);
  const tutorialDoneAckRunId = useUIStore((s) => s.tutorialDoneAckRunId);
  const setTutorialDoneAckRunId = useUIStore((s) => s.setTutorialDoneAckRunId);
  const storyFlags = useGameStore((s) => s.storyFlags);
  const storyLog = useGameStore((s) => s.storyLog);
  const identityId = useGameStore((s) => s.identityId);
  const applyAllOpeningCerts = useGameStore((s) => s.applyAllOpeningCerts);
  const setActivePanel = useGameStore((s) => s.setActivePanel);
  const summary = useCashToday();

  const quest = useMemo(
    () => deriveMainQuest({
      player,
      certificates,
      inventory,
      orders,
      tax,
      reviews,
      difficultyId,
      mainCategory,
      workflowFlags,
      storyFlags,
      storyLog,
    }),
    [player, certificates, inventory, orders, tax, reviews, difficultyId, mainCategory, workflowFlags, storyFlags, storyLog],
  );

  const todayRevenue = summary.orderPayments + summary.otherRevenue;  const todayExpenses = summary.totalExpenses;
  const dailyProfit = todayRevenue - todayExpenses;

  const pendingOrders = orders.filter((o) => o.status === 'pending').length;
  const overdueLoans = getOverdueLoans({ loans, difficultyId }, player.day);
  const totalDebt = loans.reduce((sum, l) => sum + l.repayAmount, 0);
  const nextLoanDue = loans.reduce<{ id: string; dueDay: number; repayAmount: number } | null>((soon, l) => {
    if (l.dueDay < player.day) return soon;
    return !soon || l.dueDay < soon.dueDay ? { id: l.id, dueDay: l.dueDay, repayAmount: l.repayAmount } : soon;
  }, null);
  const daysToLoanDue = nextLoanDue ? nextLoanDue.dueDay - player.day : null;
  const receivables = summarizeReceivables(useGameStore.getState());
  const shippedOrders = orders.filter((o) => o.status === 'shipped' || o.status === 'inTransit').length;
  const region = REGIONS[player.currentRegion];

  // 净资产只走 engine/valuation 的 computeNetWorth，与通关判定/报表保持同一口径；
  // 在途应收要等回款才进入现金，不在净资产里提前计入。
  const netWorth = computeNetWorth({ player, inventory, loans });
  const identityRule = identityId ? getIdentityRule(identityId) : null;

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

  const [expanded, setExpanded] = useState(false);

  const tutorial = useMemo(
    () => deriveTutorial({ workflowFlags, orders, cashLedger }),
    [workflowFlags, orders, cashLedger],
  );
  const runKey = runId ?? 'legacy';
  const showTutorial = !tutorial.allDone && tutorial.current !== null;
  const showTutorialDone = tutorial.allDone && tutorialDoneAckRunId !== runKey;
  const handleTutorialAction = () => {
    if (!tutorial.current) return;
    if (tutorial.current.panel) {
      setActivePanel(tutorial.current.panel);
    } else {
      onClose();
      setGameSpeed('8x');
    }
  };

  return (
    <Panel title="每日看板" onClose={onClose}>
      {showTutorial ? (
        <TutorialCard
          progress={tutorial}
          onAction={handleTutorialAction}
          onOpenMap={() => setActivePanel('flow')}
        />
      ) : showTutorialDone ? (
        <TutorialDoneCard
          onAcknowledge={() => setTutorialDoneAckRunId(runKey)}
          onOpenMap={() => setActivePanel('flow')}
        />
      ) : (
        <MainQuestCard
          quest={quest}
          onContinue={() => setActivePanel(quest.panel ?? 'endReport')}
          onOpenMap={() => setActivePanel('flow')}
        />
      )}

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4">
        <KpiCard label="当前资金" value={formatGold(player.gold)} color="amber" hint={KPI_GLOSSARY['当前资金']} />
        <KpiCard
          label="今日利润"
          value={`${dailyProfit > 0 ? '↑' : dailyProfit < 0 ? '↓' : '→'} ${formatGold(Math.abs(dailyProfit))}`}
          color={dailyProfit >= 0 ? 'emerald' : 'rose'}
          hint={KPI_GLOSSARY['今日利润']}
        />
        <KpiCard
          label="在途应收"
          value={formatGold(receivables.totalAmount)}
          color="cyan"
          hint={KPI_GLOSSARY['在途应收']}
        />
        <button
          onClick={() => setActivePanel('logistics')}
          className="glass p-3 text-center cursor-pointer hover:bg-slate-700/30 transition-colors rounded-lg"
          title="点击查看物流"
        >
          <p className="text-xs text-slate-500 mb-1">
            <Tooltip content={KPI_GLOSSARY['待处理订单']} widthClass="w-56">
              <span className="cursor-help underline decoration-dotted decoration-slate-600">
                待处理订单 <span className="text-slate-600">ⓘ</span>
              </span>
            </Tooltip>
          </p>
          <p className={`text-lg font-bold font-mono tabular-nums ${pendingOrders > 0 ? 'text-amber-400' : 'text-slate-400'}`}>
            {pendingOrders}
          </p>
        </button>
      </div>

      <DayReceiptCard />

      {receivables.totalAmount > 0 && (
        <div className="glass-panel mb-4 border-cyan-500/30 bg-cyan-500/5 p-3">
          <p className="text-xs text-cyan-200">
            💸 钱在路上：${receivables.totalAmount.toFixed(2)} 已发货待回款
            {receivables.earliestPaymentDay !== null && (
              <>，最近一笔预计 Day {receivables.earliestPaymentDay} 到账（{receivables.daysUntilEarliest} 天后）</>
            )}。
          </p>
          {todayRevenue === 0 && (
            <p className="text-[11px] text-slate-400 mt-1">今天营收为零不代表没生意，先在「物流」发货，回款日再查看现金。</p>
          )}
        </div>
      )}

      {/* 净资产口径常显：让玩家知道“现金”不等于“资产”，目标看的是净资产 */}
      <div className="glass-panel mb-4 flex flex-wrap items-center justify-between gap-2 border-emerald-500/25 bg-emerald-500/5 p-3 text-xs">
        <span className="text-emerald-300">
          📊 净资产 <b>${netWorth.toFixed(2)}</b>（现金 + 货值 − 负债）
          {receivables.totalAmount > 0 && (
            <span className="text-slate-400">；在途应收 ${receivables.totalAmount.toFixed(2)} 回款后计入现金</span>
          )}
        </span>
        {goal && (
          <span className="text-slate-400">
            目标：Day {goal.day} · Lv.{goal.shopLevel} · ${goal.netWorth.toLocaleString()}（净资产完成{' '}
            {goal.netWorth > 0 ? Math.min(100, Math.round((netWorth / goal.netWorth) * 100)) : 100}%）
          </span>
        )}
      </div>

      {/* 负债常显：与「在途应收」并列，让净资产 = 现金 + 应收 − 负债 一眼可算 */}
      {loans.length > 0 && (
        <div
          className={`glass-panel mb-4 p-3 ${
            daysToLoanDue !== null && daysToLoanDue <= 3
              ? 'border-rose-500/40 bg-rose-500/5'
              : 'border-amber-500/25 bg-amber-500/5'
          }`}
        >
          <p className="text-xs text-amber-200">
            🏦 负债：共 {loans.length} 笔、应还 ${totalDebt.toFixed(2)}
            {nextLoanDue && daysToLoanDue !== null && (
              <>
                ；最近一笔 {nextLoanDue.id} 将于 Day {nextLoanDue.dueDay} 到期
                （{daysToLoanDue === 0 ? '今天' : `${daysToLoanDue} 天后`}，应还 ${nextLoanDue.repayAmount.toFixed(2)}）
              </>
            )}
            。
          </p>
          {daysToLoanDue !== null && daysToLoanDue <= 3 && (
            <p className="text-[11px] text-rose-300/80 mt-1">
              逾期会按日计罚息并扣健康分。现金够就先还款，不够先发货回款或借新还旧。
            </p>
          )}
          <button
            onClick={() => setActivePanel('loans')}
            className="text-xs text-amber-300 underline underline-offset-2 hover:text-amber-200 mt-1"
          >
            打开贷款面板
          </button>
        </div>
      )}

      {/* 健康分预警（始终可见，不受折叠影响） */}
      {player.healthScore < 3.0 && (
        <div className={`glass-panel mb-4 border-2 ${player.healthScore < 2.0 ? 'border-red-500/50 bg-red-500/5' : 'border-amber-500/50 bg-amber-500/5'}`}>
          <div className="flex items-start gap-3">
            <span className="text-2xl">{player.healthScore < 2.0 ? '🚨' : '⚠️'}</span>
            <div className="flex-1">
              <h4 className={`text-sm font-bold ${player.healthScore < 2.0 ? 'text-red-300' : 'text-amber-300'}`}>
                健康分警告：{player.healthScore.toFixed(1)} / 5.0
              </h4>
              <p className="text-xs text-slate-400 mt-1">
                {overdueLoans.length > 0
                  ? `当前主要扣分来源：${overdueLoans.length} 笔贷款已逾期。请先处理贷款，不要只盯着订单和差评。`
                  : player.healthScore < 2.0
                    ? '健康分极低！归零（0）会被平台直接关店，请立即处理逾期订单、差评与逾期贷款。'
                    : '健康分偏低，继续下降将影响达人合作与店铺流量；降到 0 平台会直接关店。'}
              </p>
              <div className="mt-2 space-y-1 text-xs">
                {overdueLoans.length > 0 ? (
                  <>
                    {overdueLoans.slice(0, 3).map((loan) => {
                      const overdueDays = getLoanOverdueDays({ loans, difficultyId }, loan, player.day);
                      const remainingHealthPenalty = getRemainingLoanHealthPenalty(loan);
                      return (
                        <p key={loan.id} className="text-rose-300">
                          贷款 {loan.id} 已逾期 {overdueDays} 天，应还 ${loan.repayAmount.toFixed(2)}；
                          今日健康 −{Math.min(DAILY_LOAN_HEALTH_PENALTY, remainingHealthPenalty).toFixed(1)}
                          （每笔累计最多 −{MAX_LOAN_HEALTH_PENALTY.toFixed(1)}）。
                        </p>
                      );
                    })}
                    <button
                      onClick={() => setActivePanel('loans')}
                      className="text-amber-300 underline underline-offset-2 hover:text-amber-200"
                    >
                      打开贷款面板还款
                    </button>
                    <p className="text-slate-400">还清贷款且无逾期订单后，健康分每天恢复 0.1。</p>
                  </>
                ) : (
                  <>
                    <p className="text-slate-300">💡 补救措施：</p>
                    <ul className="text-slate-400 list-disc list-inside space-y-0.5">
                      {pendingOrders > 0 && <li>立即去「物流」发出 {pendingOrders} 个待处理订单，避免逾期扣分</li>}
                      <li>去「客服」回复差评，提升声誉间接恢复健康</li>
                      <li>当天没有新差评时，声誉每天自动回暖 1 分（最高回到 50）</li>
                      <li>避免接受高风险事件选项（如山寨商品、违规经营）；选项标有「健康分可能归零」时不要选</li>
                      <li>健康分降到 0 会被平台直接关店</li>
                    </ul>
                    <p className="text-slate-400">无逾期订单时，健康分每天恢复 0.1。</p>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── 展开/收起按钮 ── */}
      <button
        onClick={() => setExpanded(!expanded)}
        className="w-full text-center text-xs text-slate-500 hover:text-slate-300 py-2 mb-4 transition-colors cursor-pointer"
      >
        {expanded ? '▲ 收起详情' : '▼ 展开详情'}
      </button>

      {/* ── 第二层：详情（折叠） ── */}
      {expanded && (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
            <KpiCard label="今日支出" value={formatGold(todayExpenses)} color="slate" hint={KPI_GLOSSARY['今日支出']} />
            <KpiCard label="游戏天数" value={formatDay(player.day)} color="purple" hint={KPI_GLOSSARY['游戏天数']} />
            <KpiCard label="运输中" value={String(shippedOrders)} color="cyan" hint={KPI_GLOSSARY['运输中']} />
            <KpiCard label="今日新单" value={String(todayOrdersCount)} color="sky" hint={KPI_GLOSSARY['今日新单']} />
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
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

          {identityRule && (
            <div className="glass-panel mb-4 border-cyan-500/20 bg-cyan-500/[0.03]">
              <h4 className="text-sm font-bold text-cyan-300">🎭 身份规则 · {identityRule.title}</h4>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-300">{identityRule.rule}。</p>
              <p className="mt-1 text-[11px] leading-relaxed text-slate-500">⚠️ {identityRule.watchout}</p>
            </div>
          )}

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

          <RegionCard region={region} onOpenBenchmark={() => setActivePanel('benchmarks')} />
          <BenchmarkCard onOpen={() => setActivePanel('benchmarks')} />
          <DictionaryCard />
        </>
      )}
    </Panel>
  );
};
