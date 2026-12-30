// ============================================================
// 每日经营小票（日结）纯函数
// ------------------------------------------------------------
// 把现金账本按天聚合为可读的“小票”结构：收入、退款、各项支出、
// 经营利润、融资/税务过手项与现金净变动。所有数字来自 state.cashLedger，
// 不写死文案；与财务报表/归因报告共用同一账本口径。
// ============================================================
import type { CashEntry, CashKind, GameState } from '../types';
import { ledgerForDay, operatingRevenue, summarizeLedger, type LedgerSummary } from '../engine/cash';

export interface ReceiptLine {
  kind: CashKind;
  label: string;
  amount: number;
}

export interface ReceiptExtras {
  loansIn: number;
  loansOut: number;
  loanPenalties: number;
  taxCollected: number;
  taxPaid: number;
}

export interface DayReceipt {
  day: number;
  /** 当日是否有任何现金流水 */
  hasActivity: boolean;
  revenue: number;
  orderPayments: number;
  otherRevenue: number;
  refunds: number;
  expenses: ReceiptLine[];
  totalExpenses: number;
  netProfit: number;
  extras: ReceiptExtras;
  /** 现金净变动，应等于当日全部流水之和 */
  cashDelta: number;
  /** 经营利润是否为正 */
  profitable: boolean;
}

const RECEIPT_KIND_LABELS: Partial<Record<CashKind, string>> = {
  orderRevenue: '订单回款',
  otherRevenue: '其他收入',
  refund: '退款',
  platformFee: '平台佣金',
  influencerCommission: '达人佣金',
  shipping: '运费',
  storage: '仓储',
  operating: '固定成本',
  sourcing: '采购',
  salary: '工资',
  marketing: '营销',
  fine: '罚款',
  certificate: '办证',
  upgrade: '店铺升级',
  customerService: '客服',
  eventExpense: '事件支出',
  investorShare: '投资分成',
  otherExpense: '其他支出',
};

export const DAY_RECEIPT_KIND_LABELS = RECEIPT_KIND_LABELS;

export function receiptKindLabel(kind: CashKind): string {
  return RECEIPT_KIND_LABELS[kind] ?? kind;
}

/** 从某一天的流水构造小票（纯函数，测试直接用） */
export function buildDayReceipt(entries: CashEntry[], day: number): DayReceipt {
  const summary: LedgerSummary = summarizeLedger(entries);
  const revenue = operatingRevenue(summary);
  const expenses: ReceiptLine[] = Object.entries(summary.expenses)
    .filter(([, amount]) => Math.abs(amount) > 0.004)
    .map(([kind, amount]) => ({
      kind: kind as CashKind,
      label: receiptKindLabel(kind as CashKind),
      amount: Math.round(amount * 100) / 100,
    }))
    .sort((a, b) => b.amount - a.amount);
  if (summary.refunds > 0.004) {
    expenses.unshift({ kind: 'refund', label: '退款', amount: summary.refunds });
  }
  return {
    day,
    hasActivity: entries.length > 0,
    revenue,
    orderPayments: summary.orderPayments,
    otherRevenue: summary.otherRevenue,
    refunds: summary.refunds,
    expenses,
    totalExpenses: summary.totalExpenses,
    netProfit: summary.netProfit,
    extras: {
      loansIn: summary.loansIn,
      loansOut: summary.loansOut,
      loanPenalties: summary.loanPenalties,
      taxCollected: summary.taxCollected,
      taxPaid: summary.taxPaid,
    },
    cashDelta: summary.cashDelta,
    profitable: summary.netProfit >= 0,
  };
}

export function buildReceiptForDay(state: GameState, day: number): DayReceipt {
  return buildDayReceipt(ledgerForDay(state, day), day);
}

export function buildLatestReceipt(state: GameState): DayReceipt {
  return buildReceiptForDay(state, state.player.day);
}

export interface TotalsCompare {
  current: number;
  previous: number | null;
  delta: number | null;
}

/** 把今天的小票与昨天对比，供 UI 显示“较昨日 +$X” */
export function compareReceipts(today: DayReceipt, previous: DayReceipt | null): {
  netProfit: TotalsCompare;
  revenue: TotalsCompare;
} {
  if (!previous || !previous.hasActivity) {
    return {
      netProfit: { current: today.netProfit, previous: null, delta: null },
      revenue: { current: today.revenue, previous: null, delta: null },
    };
  }
  return {
    netProfit: {
      current: today.netProfit,
      previous: previous.netProfit,
      delta: Math.round((today.netProfit - previous.netProfit) * 100) / 100,
    },
    revenue: {
      current: today.revenue,
      previous: previous.revenue,
      delta: Math.round((today.revenue - previous.revenue) * 100) / 100,
    },
  };
}

function money(value: number): string {
  const abs = Math.abs(value).toFixed(2);
  const sign = value < 0 ? '-' : '';
  return `${sign}$${abs}`;
}

/** 导出为纯文本小票（可复制/贴反馈） */
export function formatReceiptText(receipt: DayReceipt): string {
  const lines: string[] = [];
  lines.push(`TokShop 经营小票 · Day ${receipt.day}`);
  lines.push('--------------------------------');
  if (!receipt.hasActivity) {
    lines.push('今天还没有现金流水。');
    return lines.join('\n');
  }
  lines.push(`经营收入  +${money(receipt.revenue)}`);
  for (const line of receipt.expenses) {
    lines.push(`${line.label}  -${money(line.amount)}`);
  }
  lines.push('--------------------------------');
  lines.push(`${receipt.netProfit >= 0 ? '经营利润' : '经营亏损'}  ${money(receipt.netProfit)}`);
  const { loansIn, loansOut, loanPenalties, taxCollected, taxPaid } = receipt.extras;
  if (loansIn > 0) lines.push(`贷款到账  +${money(loansIn)}`);
  if (loansOut > 0) lines.push(`还贷  -${money(loansOut)}`);
  if (loanPenalties > 0) lines.push(`罚息  -${money(loanPenalties)}`);
  if (taxCollected > 0) lines.push(`代收税金  +${money(taxCollected)}`);
  if (taxPaid > 0) lines.push(`缴税  -${money(taxPaid)}`);
  lines.push(`现金净变动  ${receipt.cashDelta >= 0 ? '+' : ''}${money(receipt.cashDelta)}`);
  return lines.join('\n');
}
