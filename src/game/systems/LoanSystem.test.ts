import { describe, it, expect } from 'vitest';
import { runDay } from '../engine/DayProcessor';
import { getOverdueLoans, getRemainingLoanHealthPenalty, repayLoan } from './LoanSystem';
import { ledgerForDay } from '../engine/cash';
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

  it('easy：宽限过后才计罚息，且倍率 0.7（只加应还，不每日扣现）', () => {
    const s = createTestState({ difficultyId: 'easy', loans: [overdueLoan()] });
    const ctx = runDay(s, 25); // dueDay + 15，超出宽限
    // 5000 × 3% × 0.7 = 105
    expect(ctx.state.loans[0].repayAmount).toBe(6500 + 105);
    expect(ledgerForDay(ctx.state, 25).some((entry) => entry.kind === 'loanPenalty')).toBe(false);
  });

  it('逾期罚息不会在现金与应还两处重复收取，还款时一次结清', () => {
    const s = createTestState({
      difficultyId: 'normal',
      loans: [overdueLoan()],
      player: { ...createTestState().player, gold: 20_000 },
    });
    const ctx = runDay(s, 18);
    // 当日现金只承担固定运营成本，不额外扣 150 罚息
    const cashKinds = new Set(ledgerForDay(ctx.state, 18).map((entry) => entry.kind));
    expect(cashKinds.has('loanPenalty')).toBe(false);

    const repaid = repayLoan(ctx.state, 'L1');
    expect(repaid.error).toBeUndefined();
    expect(repaid.state.loans).toHaveLength(0);
    expect(ledgerForDay(repaid.state, 18).find((entry) => entry.kind === 'loanRepay')?.amount).toBe(-6650);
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

  it('逾期罚息达到本金 150% 封顶后不再增长（现金与应还都不再变化）', () => {
    let s = createTestState({ difficultyId: 'hard', loans: [overdueLoan({ repayAmount: 6500 })] });
    const goldAtStart = createTestState({ difficultyId: 'hard' }).player.gold;
    for (let day = 11; day <= 20; day++) {
      s = runDay(s, day).state;
      expect(s.loans[0].repayAmount).toBeLessThanOrEqual(7500);
    }
    expect(s.loans[0].repayAmount).toBe(7500);
    // 罚息只计入应还，不再按日从现金里扣走
    expect(s.cashLedger.some((entry) => entry.kind === 'loanPenalty')).toBe(false);
    expect(goldAtStart).toBeGreaterThan(0);
  });

  it('逾期贷款健康扣分累计封顶，封顶期间不再每日恢复', () => {
    let s = createTestState({ difficultyId: 'normal', loans: [overdueLoan()] });
    for (let day = 18; day <= 24; day++) {
      s = runDay(s, day).state;
    }
    expect(s.loans[0].healthPenalty).toBe(1.5);
    expect(getRemainingLoanHealthPenalty(s.loans[0])).toBe(0);
    expect(s.player.healthScore).toBeCloseTo(3.5, 5);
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
    expect(recovered.player.healthScore).toBeCloseTo(0.8, 5);
  });
});

describe('loanDueReminderProcessor 到期提醒', () => {
  const make = (dueDay: number) =>
    createTestState({
      difficultyId: 'normal',
      loans: [overdueLoan({ dueDay, repayAmount: 6500 })],
      player: { ...createTestState().player, gold: 8000 },
    });

  it('到期前 3 天和 1 天各提醒一次，中间不重复', () => {
    const due = 20;
    const day3 = runDay(make(due), due - 3);
    expect(day3.state.notifications.some((n) => n.id === `loan-due-L1-${due - 3}`)).toBe(true);
    expect(day3.state.notifications.some((n) => n.type === 'info' && n.title.includes('贷款到期提醒'))).toBe(true);

    const day2 = runDay(day3.state, due - 2);
    expect(day2.state.notifications.some((n) => n.id === `loan-due-L1-${due - 2}`)).toBe(false);

    const day1 = runDay(day2.state, due - 1);
    const warn = day1.state.notifications.find((n) => n.id === `loan-due-L1-${due - 1}`);
    expect(warn?.type).toBe('warning');
    expect(warn?.message).toContain('明天到期');
    expect(warn?.message).toContain('6500.00');
  });

  it('已到期/逾期或离到期还很远时不发提醒', () => {
    const s = make(20);
    expect(runDay(s, 10).state.notifications.some((n) => n.title.includes('贷款到期提醒'))).toBe(false);
    expect(runDay(s, 20).state.notifications.some((n) => n.title.includes('贷款到期提醒'))).toBe(false);
    expect(runDay(s, 25).state.notifications.some((n) => n.title.includes('贷款到期提醒'))).toBe(false);
  });
});
