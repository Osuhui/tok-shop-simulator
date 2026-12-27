// ============================================================
// 随机事件选项「说到做到」回归
// ------------------------------------------------------------
// 深度试玩发现：部分事件选项文案承诺了贷款/股份分成/运费/涨价等机制，
// 但效果只有 gold/reputation，甚至 cost 与 -gold 双重扣费。
// 这里锁住三条底线：
//   1. 借款必须落成真实贷款记录（loans）并走 loanIn 入账；
//   2. 承诺的运费/分成必须落成 rule / pact；
//   3. 同一条选项不能既写 cost 又在 successEffects 里再扣一笔同额 gold。
// ============================================================
import { describe, it, expect } from 'vitest';
import { EVENTS } from '../data/events';
import { applyCommands, applyCommand } from '../engine/EffectBus';
import { applyInvestorShare } from '../systems/FinanceSystem';
import { ledgerForDay } from '../engine/cash';
import { createTestState } from '../testFixtures';
import type { GameEvent, GameState } from '../types';

function event(id: string): GameEvent {
  const ev = EVENTS.find(e => e.id === id);
  if (!ev) throw new Error(`缺少事件 ${id}`);
  return ev;
}

function choice(id: string, choiceId: string) {
  const c = event(id).choices.find(x => x.id === choiceId);
  if (!c) throw new Error(`事件 ${id} 缺少选项 ${choiceId}`);
  return c;
}

function apply(st: GameState, evId: string, choiceId: string): GameState {
  return applyCommands(st, choice(evId, choiceId).successEffects);
}

describe('随机事件承诺与效果一致', () => {
  it('高利贷选项落成真实贷款：本金 5000、30 天后还 7500，并记入 loanIn', () => {
    const st = createTestState({ player: { ...createTestState().player, day: 20, gold: 1000 } });
    const next = apply(st, 'evt_viral_video', 'borrow_loan');
    expect(next.player.gold).toBeCloseTo(6000, 2);
    const loan = next.loans[next.loans.length - 1];
    expect(loan).toMatchObject({ type: 'payday', principal: 5000, repayAmount: 7500, takenDay: 20, dueDay: 50 });
    expect(ledgerForDay(next, 20).some(e => e.kind === 'loanIn' && e.amount === 5000)).toBe(true);
  });

  it('极速贷来电的小额借款同样要还（本金 1000、30 天后还 1350）', () => {
    const st = createTestState({ player: { ...createTestState().player, day: 12, gold: 500 } });
    const next = apply(st, 'evt_payday_call', 'borrow');
    const loan = next.loans[next.loans.length - 1];
    expect(loan).toMatchObject({ principal: 1000, repayAmount: 1350, dueDay: 42 });
  });

  it('投资人入伙：落成 investor 契约并永久分出 5% 利润', () => {
    const st = createTestState({ player: { ...createTestState().player, day: 30, gold: 2000 } });
    const next = apply(st, 'evt_viral_video', 'find_investor');
    expect(next.pact).toMatchObject({ kind: 'investor', share: 0.05 });
    expect(next.player.gold).toBeCloseTo(12000, 2);

    // 次日盈利 1000 → 分出 50
    const profitDay = 31;
    const withProfit: GameState = {
      ...next,
      player: { ...next.player, day: profitDay },
      cashLedger: [...next.cashLedger, { day: profitDay, kind: 'orderRevenue', amount: 1000, label: '测试营收' } as const],
    };
    const shared = applyInvestorShare(withProfit, profitDay);
    expect(shared.player.gold).toBeCloseTo(next.player.gold - 50, 2);
  });

  it('物流商涨价：接受涨价真的加运费规则，换商成功真的降价 20%', () => {
    const st = createTestState({ player: { ...createTestState().player, day: 15 } });
    const hike = apply(st, 'evt_logistics_price_hike', 'accept_hike');
    expect(hike.activeRules?.some(r => r.kind === 'cost_mult' && r.key === 'shipping' && r.mult === 1.12 && r.untilDay === 30)).toBe(true);

    const switched = apply(st, 'evt_logistics_price_hike', 'switch_carrier');
    expect(switched.activeRules?.some(r => r.kind === 'cost_mult' && r.key === 'shipping' && r.mult === 0.8 && r.untilDay === 45)).toBe(true);
  });

  it('物流商长约：预付 800 后锁定 90 天运费 −20%', () => {
    const st = createTestState({ player: { ...createTestState().player, day: 25, gold: 5000 } });
    const next = apply(st, 'evt_ent_logistics_partner', 'sign_deal');
    expect(next.player.gold).toBeCloseTo(4200, 2);
    expect(next.activeRules?.some(r => r.kind === 'cost_mult' && r.key === 'shipping' && r.mult === 0.8 && r.untilDay === 115)).toBe(true);
  });

  it('同学入伙：分 5% 利润而非只加声誉', () => {
    const st = createTestState({ player: { ...createTestState().player, day: 20 } });
    const next = apply(st, 'evt_stu_classmate_partner', 'team_up');
    expect(next.pact).toMatchObject({ kind: 'partner', share: 0.05 });
  });

  it('同一条选项不能既写 cost 又在成功效果里重复扣同额现金', () => {
    const bad: string[] = [];
    for (const ev of EVENTS) {
      for (const c of ev.choices) {
        const cost: number | undefined = c.cost;
        if (cost === undefined || cost <= 0) continue;
        const dup = c.successEffects.some(
          (e): e is Extract<typeof e, { type: 'gold' }> =>
            e.type === 'gold' && 'value' in e && e.value === -cost,
        );
        if (dup) bad.push(`${ev.id}/${c.id}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('loan 指令幂等追加：多笔借款互不覆盖，日期按各自期限到期', () => {
    const st = createTestState({ player: { ...createTestState().player, day: 10, gold: 0 } });
    const one = applyCommand(st, { type: 'loan', principal: 1000, repayAmount: 1300, dueInDays: 30 });
    const two = applyCommand(one, { type: 'loan', principal: 5000, repayAmount: 7500, dueInDays: 30 });
    expect(two.loans).toHaveLength(2);
    expect(new Set(two.loans.map(l => l.id)).size).toBe(2);
    expect(two.loans.every(l => l.dueDay === 40)).toBe(true);
    expect(two.player.gold).toBeCloseTo(6000, 2);
  });
});

describe('随机事件不做「无风险恒优」选项', () => {
  it('平台首页推荐：全力备货是有代价的赌注（成功率 < 1 且有失败后果）', () => {
    const c = choice('evt_platform_feature', 'prepare_stock');
    expect(c.successRate).toBeLessThan(1);
    expect(c.failEffects.length).toBeGreaterThan(0);
    expect(c.text).toContain('70%');
  });

  it('汇率利好：落袋为安 vs 赌继续涨，两者风险不同', () => {
    const safe = choice('evt_currency_boost', 'cash_out');
    const gamble = choice('evt_currency_boost', 'wait_normal');
    expect(safe.successRate).toBe(1);
    expect(gamble.successRate).toBeLessThan(1);
    expect(gamble.text).toContain('65%');
  });

  it('供应商限时折扣：预付定金有真实折扣规则，也有抢不到的风险', () => {
    const c = choice('evt_supplier_discount', 'bulk_buy');
    expect(c.cost).toBeGreaterThan(0);
    expect(c.successRate).toBeLessThan(1);
    expect(c.failEffects.length).toBeGreaterThan(0);
    expect(c.successEffects.some((e) => e.type === 'rule' && e.rule.kind === 'cost_mult' && e.rule.key === 'sourcing')).toBe(true);
    expect(c.text).toContain('7 天');
    expect(c.text).toContain('70%');
  });
});
