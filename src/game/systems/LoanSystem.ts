// ============================================================
// 贷款与现金流（扩展 FinanceSystem）
// ============================================================
import type { GameState, Loan, LoanType } from '../types';
import type { DayProcessor } from '../engine/DayProcessor';
import { addCash, round2 } from '../engine/cash';
import { gracePeriodDays, penaltyMultiplier } from './OpeningSystem';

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
 *  难度接线：宽限期 gracePeriodDays 内不算逾期；日罚息 = 本金 3% × penaltyMultiplier。 */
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
    if (penalty > 0) {
      state = addCash(state, -penalty, 'loanPenalty', { day: ctx.day, label: loan.id });
    }
  }
  return { ...ctx, state };
};
