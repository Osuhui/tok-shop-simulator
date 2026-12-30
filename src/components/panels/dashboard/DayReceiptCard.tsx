import React, { useState } from 'react';
import { useGameStore } from '../../../stores/gameStore';
import { buildDayReceipt, formatReceiptText } from '../../../game/systems/DayReceipt';
import { formatGold } from '../../../utils/format';

function signedGold(value: number): string {
  return `${value >= 0 ? '+' : '−'}${formatGold(Math.abs(value))}`;
}

/**
 * 每日经营小票（日结反馈）
 * - 数字全部来自 cashLedger，与财务报表/归因报告共用账本；
 * - 折叠状态只显示收入/支出/净利，展开后是“小票”明细；
 * - 可切换今日/昨日，帮助玩家把“今天和昨天”对上。
 */
export const DayReceiptCard: React.FC = () => {
  const cashLedger = useGameStore((s) => s.cashLedger);
  const day = useGameStore((s) => s.player.day);
  const [view, setView] = useState<'today' | 'yesterday'>('today');
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState('');

  const targetDay = view === 'yesterday' ? Math.max(1, day - 1) : day;
  const entries = (cashLedger ?? []).filter((entry) => entry.day === targetDay);
  const receipt = buildDayReceipt(entries, targetDay);
  const canShowYesterday = day > 1;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(formatReceiptText(receipt));
      setCopied('已复制小票');
    } catch {
      setCopied('复制失败，可手动展开查看');
    }
    window.setTimeout(() => setCopied(''), 2000);
  };

  return (
    <div className="glass-panel mb-4 border-slate-600/40 bg-slate-900/40 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-sm font-bold text-slate-200">
            🧾 {view === 'today' ? '今日小票' : '昨日小票'}
          </span>
          <span className="text-[11px] text-slate-500">Day {receipt.day}</span>
          {canShowYesterday && (
            <button
              onClick={() => setView((v) => (v === 'today' ? 'yesterday' : 'today'))}
              className="rounded border border-slate-600/70 px-2 py-0.5 text-[10px] text-slate-400 hover:border-teal-400 hover:text-teal-200 transition-colors cursor-pointer"
            >
              {view === 'today' ? '看昨日' : '看今日'}
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs">
          {receipt.hasActivity ? (
            <>
              <span className="text-slate-400">
                收入 <b className="font-mono text-emerald-300">{formatGold(receipt.revenue)}</b>
              </span>
              <span className="text-slate-400">
                支出 <b className="font-mono text-rose-300">{formatGold(receipt.totalExpenses)}</b>
              </span>
              <span className={receipt.netProfit >= 0 ? 'text-emerald-300' : 'text-rose-300'}>
                净利 <b className="font-mono">{signedGold(receipt.netProfit)}</b>
              </span>
            </>
          ) : (
            <span className="text-slate-500">这一天还没有流水</span>
          )}
          <button
            onClick={() => setOpen((v) => !v)}
            className="text-[11px] text-slate-400 underline underline-offset-2 hover:text-slate-200 cursor-pointer"
          >
            {open ? '收起明细' : '查看明细'}
          </button>
        </div>
      </div>

      {open && (
        <div className="mt-3 rounded-xl border border-dashed border-slate-600/70 bg-black/25 p-3 font-mono text-[11px] leading-relaxed">
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-dashed border-slate-700 text-slate-400">
            <span>TOKSHOP 小店 · 日结小票</span>
            <button
              onClick={handleCopy}
              className="font-sans text-[10px] text-teal-300 hover:text-teal-200 underline underline-offset-2 cursor-pointer"
            >
              {copied || '复制小票'}
            </button>
          </div>

          {!receipt.hasActivity ? (
            <p className="py-4 text-center text-slate-500">
              这一天还没有现金流水；采购、回款、缴税或支付固定成本后会出现在这里。
            </p>
          ) : (
            <>
              <div className="mt-2 space-y-1">
                {receipt.orderPayments > 0 && (
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-300">订单回款</span>
                    <span className="text-emerald-300">+{formatGold(receipt.orderPayments)}</span>
                  </div>
                )}
                {receipt.otherRevenue > 0 && (
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-300">其他收入</span>
                    <span className="text-emerald-300">+{formatGold(receipt.otherRevenue)}</span>
                  </div>
                )}
                {receipt.expenses.map((line) => (
                  <div key={line.kind} className="flex justify-between gap-2">
                    <span className="text-slate-300">{line.label}</span>
                    <span className="text-rose-300">−{formatGold(line.amount)}</span>
                  </div>
                ))}
              </div>

              <div className="my-2 border-t border-dashed border-slate-700" />
              <div className="flex justify-between gap-2 font-bold">
                <span className="text-slate-100">{receipt.netProfit >= 0 ? '经营利润' : '经营亏损'}</span>
                <span className={receipt.netProfit >= 0 ? 'text-emerald-300' : 'text-rose-300'}>
                  {signedGold(receipt.netProfit)}
                </span>
              </div>

              {(receipt.extras.loansIn > 0 ||
                receipt.extras.loansOut > 0 ||
                receipt.extras.loanPenalties > 0 ||
                receipt.extras.taxCollected > 0 ||
                receipt.extras.taxPaid > 0) && (
                <div className="mt-2 space-y-1 text-slate-400">
                  {receipt.extras.loansIn > 0 && (
                    <div className="flex justify-between gap-2">
                      <span>贷款到账</span>
                      <span className="text-emerald-300">+{formatGold(receipt.extras.loansIn)}</span>
                    </div>
                  )}
                  {receipt.extras.loansOut > 0 && (
                    <div className="flex justify-between gap-2">
                      <span>还贷</span>
                      <span className="text-rose-300">−{formatGold(receipt.extras.loansOut)}</span>
                    </div>
                  )}
                  {receipt.extras.loanPenalties > 0 && (
                    <div className="flex justify-between gap-2">
                      <span>罚息</span>
                      <span className="text-rose-300">−{formatGold(receipt.extras.loanPenalties)}</span>
                    </div>
                  )}
                  {receipt.extras.taxCollected > 0 && (
                    <div className="flex justify-between gap-2">
                      <span>代收税金</span>
                      <span className="text-slate-400">+{formatGold(receipt.extras.taxCollected)}</span>
                    </div>
                  )}
                  {receipt.extras.taxPaid > 0 && (
                    <div className="flex justify-between gap-2">
                      <span>缴税</span>
                      <span className="text-slate-400">−{formatGold(receipt.extras.taxPaid)}</span>
                    </div>
                  )}
                </div>
              )}

              <div className="mt-2 pt-2 border-t border-dashed border-slate-700 flex justify-between gap-2 text-slate-400">
                <span>现金净变动</span>
                <span className={receipt.cashDelta >= 0 ? 'text-emerald-300' : 'text-rose-300'}>
                  {signedGold(receipt.cashDelta)}
                </span>
              </div>
              <p className="mt-2 font-sans text-[10px] leading-relaxed text-slate-500">
                经营利润 = 收入 − 退款 − 经营支出；不扣贷款本金、不扣代收税金。采购/升级/办证等一次性支出计入当日支出，所以单日净利可能为负。
              </p>
            </>
          )}
        </div>
      )}
    </div>
  );
};
