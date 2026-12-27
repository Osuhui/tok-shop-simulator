import React from 'react';
import { Panel } from '../ui/Panel';
import { useGameStore } from '../../stores/gameStore';
import { formatGold, formatNumber } from '../../utils/format';
import { useCashToday } from '../../hooks/useCashToday';
import { BANKRUPTCY_THRESHOLD, calculateDailyFixedCost } from '../../game/engine/formulas';
import { getActiveRuleMults } from '../../game/engine/StoryDirector';
import { summarizeReceivables } from '../../game/systems/Receivables';
import { LEDGER_KEEP_DAYS } from '../../game/engine/cash';

interface Props { onClose: () => void }

export const FinancePanel: React.FC<Props> = ({ onClose }) => {
  const player = useGameStore(s => s.player);
  const orders = useGameStore(s => s.orders);
  const employees = useGameStore(s => s.employees);
  const inventory = useGameStore(s => s.inventory);
  useGameStore(s => s.activeRules);
  const cashLedger = useGameStore(s => s.cashLedger);
  const summary = useCashToday();
  const dailyFixedCost = calculateDailyFixedCost(
    { player, employees, inventory },
    getActiveRuleMults(useGameStore.getState()).costMult.operating,
  );
  const todayRevenue = summary.orderPayments + summary.otherRevenue;
  const todayExpenses = summary.totalExpenses;

  const receivables = summarizeReceivables(useGameStore.getState());

  const totalPendingAmount = orders
    .filter(o => o.status === 'pending')
    .reduce((sum, o) => sum + o.totalAmount, 0);

  const { earliestPaymentDay, latestPaymentDay, daysUntilEarliest } = receivables;
  const paymentEta = earliestPaymentDay === null || latestPaymentDay === null
    ? '暂无待回款订单'
    : `预计 Day ${earliestPaymentDay}${latestPaymentDay !== earliestPaymentDay ? `–${latestPaymentDay}` : ''} 到账（最近 ${daysUntilEarliest} 天后）`;

  const netToday = summary.netProfit;

  return (
    <Panel title="💰 财务报表" onClose={onClose}>
      {/* 概览 */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
        <div className="bg-slate-800/50 rounded-lg p-3 text-center">
          <p className="text-xs text-slate-500 mb-1">现金余额</p>
          <p className="text-xl font-bold text-amber-400">{formatGold(player.gold)}</p>
        </div>
        <div className="bg-slate-800/50 rounded-lg p-3 text-center">
          <p className="text-xs text-slate-500 mb-1">今日营收</p>
          <p className="text-xl font-bold text-emerald-400">{formatGold(todayRevenue)}</p>
        </div>
        <div className="bg-slate-800/50 rounded-lg p-3 text-center">
          <p className="text-xs text-slate-500 mb-1">今日支出</p>
          <p className="text-xl font-bold text-red-400">{formatGold(todayExpenses)}</p>
        </div>
        <div className={`bg-slate-800/50 rounded-lg p-3 text-center`}>
          <p className="text-xs text-slate-500 mb-1">今日净利</p>
          <p className={`text-xl font-bold ${netToday >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
            {netToday >= 0 ? '+' : ''}{formatGold(netToday)}
          </p>
        </div>
      </div>

      {/* 详细 */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mb-4">
        <div className="bg-slate-800/50 rounded-lg p-4">
          <h4 className="text-sm text-slate-400 mb-2">📈 累计数据</h4>
          <div className="space-y-1 text-sm">
            <div className="flex justify-between">
              <span className="text-slate-500">累计营收</span>
              <span className="text-slate-300">{formatGold(player.totalRevenue)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">累计订单</span>
              <span className="text-slate-300">{formatNumber(player.totalOrdersCompleted)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">累计罚款</span>
              <span className="text-red-400">{formatGold(player.totalFines)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">店铺等级</span>
              <span className="text-purple-400">Lv.{player.shopLevel}</span>
            </div>
          </div>
        </div>

        <div className="bg-slate-800/50 rounded-lg p-4">
          <h4 className="text-sm text-slate-400 mb-2">📋 应收应付</h4>
          <div className="space-y-1 text-sm">
            <div className="flex justify-between">
              <span className="text-slate-500">待发货订单金额</span>
              <span className="text-amber-400">{formatGold(totalPendingAmount)}</span>
            </div>
            <div>
              <div className="flex justify-between">
                <span className="text-slate-500">已发货待回款</span>
                <span className="text-cyan-400">{formatGold(receivables.totalAmount)}</span>
              </div>
              <p className="mt-1 text-right text-xs text-slate-500">{paymentEta}</p>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">每日固定成本</span>
              <span className="text-slate-400">{formatGold(dailyFixedCost)}</span>
            </div>
          </div>
        </div>
      </div>

      {/* 近期现金流水（已在 store 的 cashLedger 里，报表直接展示） */}
      {(() => {
        const entries = (cashLedger ?? []).slice(-30).reverse();
        const KIND_TEXT: Record<string, string> = {
          orderRevenue: '订单回款', otherRevenue: '其他收入', refund: '退款', platformFee: '平台佣金',
          influencerCommission: '达人佣金', shipping: '运费', storage: '仓储', operating: '固定成本',
          sourcing: '采购', salary: '工资', marketing: '营销', fine: '罚款', certificate: '办证',
          upgrade: '店铺升级', customerService: '客服', eventExpense: '事件支出', investorShare: '投资分成',
          otherExpense: '其他支出', loanIn: '贷款到账', loanRepay: '还贷', loanPenalty: '罚息',
          taxCollected: '代收税金', taxPaid: '缴税',
        };
        return (
          <div className="bg-slate-800/50 rounded-lg p-4 mb-4">
            <h4 className="text-sm text-slate-400 mb-2">🧾 近期流水（最近 30 笔，账本保留近 {LEDGER_KEEP_DAYS} 天）</h4>
            {entries.length === 0 ? (
              <p className="text-xs text-slate-500">暂无流水。</p>
            ) : (
              <div className="space-y-1 text-xs">
                {(() => {
                  const seen = new Map<string, number>();
                  return entries.map((e) => {
                    const base = `${e.day}|${e.kind}|${e.label ?? ''}|${e.amount}`;
                    const n = (seen.get(base) ?? 0) + 1;
                    seen.set(base, n);
                    const key = `${base}|${n}`;
                    return (
                      <div key={key} className="flex justify-between gap-2">
                        <span className="text-slate-500 shrink-0">Day {e.day}</span>
                        <span className="text-slate-300 flex-1 truncate">
                          {KIND_TEXT[e.kind] ?? e.kind}
                          {e.label ? ` · ${e.label}` : ''}
                        </span>
                        <span className={e.amount >= 0 ? 'text-emerald-400 shrink-0' : 'text-red-400 shrink-0'}>
                          {e.amount >= 0 ? '+' : '−'}${Math.abs(e.amount).toFixed(2)}
                        </span>
                      </div>
                    );
                  });
                })()}
              </div>
            )}
          </div>
        );
      })()}

      {/* 现金流警告 */}
      {player.gold < 500 && (
        <div className="bg-red-500/10 border border-red-600 rounded-lg p-3 text-sm">
          <p className="text-red-400 font-bold">⚠️ 现金流警告</p>
          <p className="text-red-300/70 text-xs mt-1">
            当前现金低于 $500，已进入周转警戒区；现金跌破 ${formatGold(BANKRUPTCY_THRESHOLD)} 才会破产。请尽快发货回款或考虑借款！
          </p>
        </div>
      )}
    </Panel>
  );
};
