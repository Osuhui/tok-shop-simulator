// ============================================================
// 贷款与现金流（扩展 FinanceSystem）
// ============================================================
import type { GameState, Loan, LoanType } from '../types';
import type { DayProcessor } from '../engine/DayProcessor';
import { addCash, round2 } from '../engine/cash';
import { gracePeriodDays, penaltyMultiplier } from './OpeningSystem';
import { appendNotification } from './NotificationSystem';

interface LoanProduct {
  type: LoanType;
  name: string;
  principal: number;
  repayMultiplier: number; // 还款 = 本金 × 倍率
  dueInDays: number;
  minShopLevel: number;
  desc: string;
}

export const LOAN_PRODUCTS: Record<LoanType, LoanProduct> = {
  payday: {
    type: 'payday',
    name: '极速贷',
    principal: 5000,
    repayMultiplier: 1.3,
    dueInDays: 30,
    minShopLevel: 1,
    desc: '高利贷，30 天还本息 130%，逾期重罚',
  },
  bank: {
    type: 'bank',
    name: '银行经营贷',
    principal: 10000,
    repayMultiplier: 1.1,
    dueInDays: 60,
    minShopLevel: 5,
    desc: '低息需店铺 Lv.5，审核门槛高',
  },
};

let loanSeq = 0;

/** 根据店铺等级计算最大贷款数量限制 */
function getMaxLoans(shopLevel: number): number {
  if (shopLevel >= 6) return 5;
  if (shopLevel >= 4) return 3;
  if (shopLevel >= 2) return 2;
  return 1;
}

export function takeLoan(state: GameState, type: LoanType, day: number): { state: GameState; error?: string } {
  const prod = LOAN_PRODUCTS[type];
  if (state.player.shopLevel < prod.minShopLevel) {
    return { state, error: `需店铺等级达到 Lv.${prod.minShopLevel}` };
  }
  if (state.player.gold < 0 && type === 'bank') {
    return { state, error: '银行审核未通过' };
  }
  
  // 贷款数量限制：防止无限借贷
  const maxLoans = getMaxLoans(state.player.shopLevel);
  if (state.loans.length >= maxLoans) {
    return { state, error: `已达贷款上限（Lv.${state.player.shopLevel} 最多 ${maxLoans} 笔贷款）` };
  }
  
  const loan: Loan = {
    id: `loan-${day}-${loanSeq++}`,
    type,
    principal: prod.principal,
    repayAmount: Math.round(prod.principal * prod.repayMultiplier),
    dueDay: day + prod.dueInDays,
    takenDay: day,
  };
  return {
    state: addCash(
      { ...state, loans: [...state.loans, loan] },
      prod.principal,
      'loanIn',
      { day, label: prod.name },
    ),
  };
}

export function repayLoan(state: GameState, loanId: string): { state: GameState; error?: string } {
  const loan = state.loans.find((l) => l.id === loanId);
  if (!loan) return { state, error: '贷款不存在' };
  if (state.player.gold < loan.repayAmount) return { state, error: '资金不足' };
  return {
    state: addCash(
      { ...state, loans: state.loans.filter((l) => l.id !== loanId) },
      -loan.repayAmount,
      'loanRepay',
      { label: loan.id },
    ),
  };
}

/** 到期前提醒的天数窗口：dueDay - day 落在 (0, LOAN_DUE_REMIND_DAYS] 内 */
export const LOAN_DUE_REMIND_DAYS = 3;

/** 即将到期（尚未逾期）的贷款：欠款记录里提醒玩家一次，避免忘了还款掉健康分 */
export const loanDueReminderProcessor: DayProcessor = (ctx) => {
  const { state, day } = ctx;
  const grace = gracePeriodDays(state);
  let next = state;
  for (const loan of state.loans) {
    const daysLeft = loan.dueDay - day;
    if (daysLeft <= 0 || daysLeft > LOAN_DUE_REMIND_DAYS) continue;
    // 只在“还剩 3 天”和“还剩 1 天”各提醒一次，避免天天弹
    if (daysLeft !== LOAN_DUE_REMIND_DAYS && daysLeft !== 1) continue;
    const title = `⏰ 贷款到期提醒：${loan.id}`;
    const text =
      daysLeft === 1
        ? `贷款 ${loan.id} 明天到期，应还 $${loan.repayAmount.toFixed(2)}（当前现金 $${state.player.gold.toFixed(2)}）。` +
          (grace > 0 ? `到期后宽限 ${grace} 天。` : '到期隔天起算逾期。')
        : `贷款 ${loan.id} 还有 ${daysLeft} 天到期（Day ${loan.dueDay}），应还 $${loan.repayAmount.toFixed(2)}。`;
    next = {
      ...next,
      notifications: appendNotification(next.notifications, {
        id: `loan-due-${loan.id}-${day}`,
        title,
        message: text,
        type: daysLeft === 1 ? 'warning' : 'info',
        timestamp: Date.now(),
        day,
        read: false,
      }),
    };
  }
  return next === state ? ctx : { ...ctx, state: next };
};

export const MAX_LOAN_HEALTH_PENALTY = 1.5;
export const DAILY_LOAN_HEALTH_PENALTY = 0.3;

type LoanState = Pick<GameState, 'loans' | 'difficultyId'>;

export function getOverdueLoans(state: LoanState, day: number): Loan[] {
  const grace = gracePeriodDays(state);
  return state.loans.filter((loan) => day > loan.dueDay + grace);
}

export function getLoanOverdueDays(state: LoanState, loan: Loan, day: number): number {
  return Math.max(0, day - loan.dueDay - gracePeriodDays(state));
}

export function getRemainingLoanHealthPenalty(loan: Loan): number {
  return round2(Math.max(0, MAX_LOAN_HEALTH_PENALTY - (loan.healthPenalty ?? 0)));
}

/** 每日检查：逾期贷款产生罚息并扣健康分；两项惩罚分别封顶，避免长期锁死。
 *  难度接线：宽限期 gracePeriodDays 内不算逾期；日罚息 = 本金 3% × penaltyMultiplier。
 *  记账口径：罚息只计入应还金额（repayAmount），还款时一次性随本金结清，**不再每日扣现**，
 *  否则同日"现金扣一笔 + 应还加一笔"会把罚息收两遍。 */
export const loanProcessor: DayProcessor = (ctx) => {
  const penaltyMult = penaltyMultiplier(ctx.state);
  const overdue = getOverdueLoans(ctx.state, ctx.day);
  if (overdue.length === 0) return ctx;
  let state = ctx.state;
  for (const loan of overdue) {
    const cap = Math.round(loan.principal * 1.5);
    const penalty =
      loan.repayAmount >= cap
        ? 0
        : Math.min(Math.round(loan.principal * 0.03 * penaltyMult), cap - loan.repayAmount);
    const remainingHealthPenalty = getRemainingLoanHealthPenalty(loan);
    const appliedHealthPenalty = Math.min(DAILY_LOAN_HEALTH_PENALTY, remainingHealthPenalty);
    const healthPenalty = round2((loan.healthPenalty ?? 0) + appliedHealthPenalty);

    state = {
      ...state,
      loans: state.loans.map((l) =>
        l.id === loan.id
          ? { ...l, repayAmount: Math.min(l.repayAmount + penalty, cap), healthPenalty }
          : l,
      ),
      player: {
        ...state.player,
        healthScore: Math.max(0, round2(state.player.healthScore - appliedHealthPenalty)),
      },
    };
  }
  return { ...ctx, state };
};
