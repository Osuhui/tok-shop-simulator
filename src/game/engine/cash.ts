// ============================================================
// 现金账本：所有金币变动的唯一记账通道
// ------------------------------------------------------------
// 设计目标（见 docs/plans/Repair_Plan_2026-11-03.md ADR-3）：
// 1. 任何改动 player.gold 的代码都必须经过 addCash()，同时落一条流水；
// 2. 日报表由流水聚合而成，因此"报表"与"真实现金"在结构上不可能分叉；
// 3. 恒等式：Δgold(当日) === netProfit + financingNet + taxNet
//    —— netProfit 只含经营损益，融资与代收代缴单独列示。
// ============================================================
import type { CashEntry, CashKind, GameState } from '../types';

/** 经营收入类 */
const REVENUE_KINDS: CashKind[] = ['orderRevenue', 'otherRevenue'];
/** 经营支出类（恒为负） */
const EXPENSE_KINDS: CashKind[] = [
  'refund',
  'platformFee',
  'influencerCommission',
  'shipping',
  'storage',
  'operating',
  'sourcing',
  'salary',
  'marketing',
  'fine',
  'certificate',
  'upgrade',
  'customerService',
  'eventExpense',
  'investorShare',
  'otherExpense',
];
/** 融资类（本金进出，不计入经营利润） */
const FINANCING_KINDS: CashKind[] = ['loanIn', 'loanRepay', 'loanPenalty'];
/** 税务代收代缴（过手负债，不计入经营利润） */
const TAX_KINDS: CashKind[] = ['taxCollected', 'taxPaid'];

/** 账本保留天数：要能在财务面板回看近一个月流水，不再只留 3 天；条目数另设上限防存档膨胀 */
export const LEDGER_KEEP_DAYS = 30;
const LEDGER_MAX_ENTRIES = 800;

export function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

/**
 * 唯一现金变动入口：改金币 + 记一条流水。
 * @param amount 正数进账、负数出账
 */
export function addCash(
  state: GameState,
  amount: number,
  kind: CashKind,
  opts: { label?: string; day?: number } = {},
): GameState {
  const delta = round2(amount);
  const day = opts.day ?? state.player.day;
  if (delta === 0) return state;

  const entry: CashEntry = { day, kind, amount: delta, label: opts.label };
  const ledger = [...(state.cashLedger ?? []), entry].filter((e) => e.day >= day - LEDGER_KEEP_DAYS);
  return {
    ...state,
    player: { ...state.player, gold: round2(state.player.gold + delta) },
    // 累计现金变动：与流水并行维护，使得"流水只保留近几天"也不破坏对账
    cashTotal: round2((state.cashTotal ?? 0) + delta),
    cashLedger: ledger.slice(-LEDGER_MAX_ENTRIES),
  };
}

/** 取某一天的流水 */
export function ledgerForDay(state: GameState, day: number): CashEntry[] {
  return (state.cashLedger ?? []).filter((e) => e.day === day);
}

export interface LedgerSummary {
  /** 订单回款（不含代收税金） */
  orderPayments: number;
  /** 其他经营收入（含事件奖励、引导奖励） */
  otherRevenue: number;
  /** 退款（正数） */
  refunds: number;
  /** 经营支出明细（正数） */
  expenses: Record<string, number>;
  /** 经营支出合计（正数） */
  totalExpenses: number;
  /** 融资流入 / 流出 / 罚息（正数） */
  loansIn: number;
  loansOut: number;
  loanPenalties: number;
  /** 代收税金 / 已缴税金（正数） */
  taxCollected: number;
  taxPaid: number;
  /** 经营利润 = 收入 - 退款 - 经营支出 */
  netProfit: number;
  /** 融资净额（流入 - 流出 - 罚息） */
  financingNet: number;
  /** 代收代缴净额（收 - 缴） */
  taxNet: number;
  /** 当日现金净变动，应等于 Δgold */
  cashDelta: number;
}

const EMPTY_EXPENSES: Record<string, number> = {};

/** 把一天的流水聚合成财务报表口径 */
export function summarizeLedger(entries: CashEntry[]): LedgerSummary {
  let orderPayments = 0;
  let otherRevenue = 0;
  let refunds = 0;
  const expenses: Record<string, number> = { ...EMPTY_EXPENSES };
  let loansIn = 0;
  let loansOut = 0;
  let loanPenalties = 0;
  let taxCollected = 0;
  let taxPaid = 0;

  for (const e of entries) {
    if (REVENUE_KINDS.includes(e.kind)) {
      if (e.kind === 'orderRevenue') orderPayments += e.amount;
      else otherRevenue += e.amount;
      continue;
    }
    if (EXPENSE_KINDS.includes(e.kind)) {
      if (e.kind === 'refund') refunds += Math.abs(e.amount);
      else expenses[e.kind] = round2((expenses[e.kind] ?? 0) + Math.abs(e.amount));
      continue;
    }
    if (FINANCING_KINDS.includes(e.kind)) {
      if (e.kind === 'loanIn') loansIn += e.amount;
      else if (e.kind === 'loanRepay') loansOut += Math.abs(e.amount);
      else loanPenalties += Math.abs(e.amount);
      continue;
    }
    if (TAX_KINDS.includes(e.kind)) {
      if (e.kind === 'taxCollected') taxCollected += e.amount;
      else taxPaid += Math.abs(e.amount);
    }
  }

  const totalExpenses = round2(
    Object.values(expenses).reduce((a, b) => a + b, 0) + refunds,
  );
  const netProfit = round2(orderPayments + otherRevenue - totalExpenses);
  const financingNet = round2(loansIn - loansOut - loanPenalties);
  const taxNet = round2(taxCollected - taxPaid);
  const cashDelta = round2(
    entries.reduce((sum, e) => sum + e.amount, 0),
  );

  return {
    orderPayments: round2(orderPayments),
    otherRevenue: round2(otherRevenue),
    refunds: round2(refunds),
    expenses,
    totalExpenses,
    loansIn: round2(loansIn),
    loansOut: round2(loansOut),
    loanPenalties: round2(loanPenalties),
    taxCollected: round2(taxCollected),
    taxPaid: round2(taxPaid),
    netProfit,
    financingNet,
    taxNet,
    cashDelta,
  };
}

/** 供 UI/测试使用：当日常规经营营收（不含税金、不含融资） */
export function operatingRevenue(summary: LedgerSummary): number {
  return round2(summary.orderPayments + summary.otherRevenue);
}
