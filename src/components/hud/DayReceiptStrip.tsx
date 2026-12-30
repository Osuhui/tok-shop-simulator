import React from 'react';
import { useGameStore } from '../../stores/gameStore';
import { buildDayReceipt } from '../../game/systems/DayReceipt';
import { formatGold } from '../../utils/format';

/**
 * 主界面顶部紧凑小票条：不打开看板也能一眼看到今天的收入/支出/净利。
 * 有流水才显示，避免开局第一天铺满空白。
 */
export const DayReceiptStrip: React.FC = () => {
  const day = useGameStore((s) => s.player.day);
  const ledger = useGameStore((s) => s.cashLedger);
  const entries = (ledger ?? []).filter((entry) => entry.day === day);
  if (entries.length === 0) return null;

  const receipt = buildDayReceipt(entries, day);
  const profitColor = receipt.netProfit >= 0 ? 'text-emerald-300' : 'text-rose-300';
  return (
    <button
      onClick={() => useGameStore.getState().setActivePanel('dashboard')}
      className="pointer-events-auto flex items-center gap-2 rounded-full border border-slate-600/60 bg-slate-950/70 px-3 py-1 text-[10px] backdrop-blur-sm hover:border-teal-400/60 transition-colors cursor-pointer"
      title="打开今日经营小票"
    >
      <span className="text-slate-400">🧾 Day {day}</span>
      <span className="text-emerald-300 font-mono">收 {formatGold(receipt.revenue)}</span>
      <span className="text-rose-300 font-mono">支 {formatGold(receipt.totalExpenses)}</span>
      <span className={`font-mono font-bold ${profitColor}`}>
        净 {receipt.netProfit >= 0 ? '+' : '−'}
        {formatGold(Math.abs(receipt.netProfit))}
      </span>
    </button>
  );
};
