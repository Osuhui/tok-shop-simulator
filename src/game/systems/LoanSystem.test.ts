import { describe, it, expect } from 'vitest';
import { runDay } from '../engine/DayProcessor';
import { getOverdueLoans, getRemainingLoanHealthPenalty, repayLoan } from './LoanSystem';
import { createTestState } from '../testFixtures';
import type { Loan } from '../types';

const overdueLoan = (overrides: Partial<Loan> = {}): Loan => ({
  id: 'L1', type: 'payday', principal: 5000, repayAmount: 6500, dueDay: 10, takenDay: 0,
  ...overrides,
});

describe('loanProcessor 难度接线（宽限 + 罚息倍率）', () => {
  it('easy：宽限 14 天内逾期不罚息', () => {
    const s = createTestState({ difficultyId: 'easy', loans: [overdueLoan()] });
    const ctx = runDay(s, 12); // dueDay + 2，仍在宽限内
    expect(ctx.state.loans[0].repayAmount).toBe(6500);
  });

  it('easy：宽限过后才罚息，且倍率 0.7', () => {
    const s = createTestState({ difficultyId: 'easy', loans: [overdueLoan()] });
    const ctx = runDay(s, 25); // dueDay + 15，超出宽限
    // 5000 × 3% × 0.7 = 105
    expect(ctx.state.loans[0].repayAmount).toBe(6500 + 105);
    expect(ctx.state.player.gold).toBeLessThan(s.player.gold);
  });

  it('normal：宽限 7 天，宽限后日罚息 = 本金 3% × 1.0', () => {
    const s = createTestState({ difficultyId: 'normal', loans: [overdueLoan()] });
    const ctx = runDay(s, 18); // dueDay + 8
    expect(ctx.state.loans[0].repayAmount).toBe(6500 + 150);
  });

  it('hard：0 宽限，宽限后日罚息 = 本金 3% × 1.3', () => {
    const s = createTestState({ difficultyId: 'hard', loans: [overdueLoan()] });
    const ctx = runDay(s, 11); // dueDay + 1
    expect(ctx.state.loans[0].repayAmount).toBe(6500 + 195);
  });

  it('罚息封顶为本金 150%，到顶后债务冻结不再增长', () => {
    const s = createTestState({ difficultyId: 'hard', loans: [overdueLoan({ repayAmount: 7500 })] });
    const ctx = runDay(s, 11);
    expect(ctx.state.loans[0].repayAmount).toBe(7500);
  });

  it('逾期贷款健康扣分累计封顶，不再锁死健康分', () => {
    let s = createTestState({ difficultyId: 'normal', loans: [overdueLoan()] });
    for (let day = 18; day <= 24; day++) {
      s = runDay(s, day).state;
    }
    expect(s.loans[0].healthPenalty).toBe(1.5);
    expect(getRemainingLoanHealthPenalty(s.loans[0])).toBe(0);
    expect(s.player.healthScore).toBeCloseTo(4.2, 5);
  });

  it('宽限期口径统一：面板与处理器使用同一组逾期贷款', () => {
    const s = createTestState({ difficultyId: 'normal', loans: [overdueLoan()] });
    expect(getOverdueLoans(s, 17)).toHaveLength(0);
    expect(getOverdueLoans(s, 18)).toHaveLength(1);
  });

  it('还清逾期贷款后，无逾期订单时每天恢复 0.1 健康分', () => {
    let s = createTestState({
      difficultyId: 'normal',
      loans: [overdueLoan()],
      player: { ...createTestState().player, gold: 20_000, healthScore: 1 },
    });
    s = runDay(s, 18).state;
    const repaid = repayLoan(s, 'L1');
    expect(repaid.error).toBeUndefined();

    const recovered = runDay(repaid.state, 19).state;
    expect(recovered.loans).toHaveLength(0);
    expect(recovered.player.healthScore).toBeCloseTo(0.9, 5);
  });
});
