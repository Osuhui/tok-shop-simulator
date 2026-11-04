// ============================================================
// 当日现金/损益（实时派生）
// ------------------------------------------------------------
// todayRevenue / todayExpenses 是在"跨天结算"时写入的快照，
// 玩家当天的采购、发货等即时支出不会体现在里面。
// 面板一律用这个 hook 现算，保证看到的数字与账本一致。
// ============================================================
import { useMemo } from 'react';
import { useGameStore } from '../stores/gameStore';
import { summarizeLedger } from '../game/engine/cash';

export function useCashToday() {
  const cashLedger = useGameStore((s) => s.cashLedger);
  const day = useGameStore((s) => s.player.day);

  return useMemo(() => {
    const entries = (cashLedger ?? []).filter((e) => e.day === day);
    return summarizeLedger(entries);
  }, [cashLedger, day]);
}
