import { describe, it, expect } from 'vitest';
import { eventConditionMet, driveChainEvent, tryTriggerEvent } from './EventEngine';
import { createTestState } from '../testFixtures';
import type { GameEvent, CertId, Certificate } from '../types';

const openEv = (certId: CertId, stage: number): GameEvent => ({
  id: `evt_open_${certId}`,
  title: 't',
  description: 'd',
  type: 'neutral',
  triggerCondition: { openingCert: certId, minDay: 1, probability: 1 },
  choices: [],
  cooldownDays: 0,
  chainId: 'OPENING_CHAIN',
  chainStage: stage,
});

const POOL: GameEvent[] = [
  openEv('SELLER_VERIFY', 0),
  openEv('BUSINESS_LICENSE', 1),
  openEv('RECEIVING_ACCOUNT', 2),
  openEv('CUSTOMS_REG', 3),
];

const cert = (id: CertId, status: Certificate['status']): Certificate => ({
  id, name: id, layer: 'L0', cost: 0, leadTimeDays: 1, status, unlocks: [],
});

describe('EventEngine · 筹备开店链', () => {
  it('openingCert 门控：仅本难度要求且未申请的证才引导', () => {
    const normal = createTestState({ difficultyId: 'normal' }); // 要求 SELLER_VERIFY + RECEIVING_ACCOUNT
    expect(eventConditionMet(normal, openEv('SELLER_VERIFY', 0))).toBe(true);
    expect(eventConditionMet(normal, openEv('RECEIVING_ACCOUNT', 2))).toBe(true);
    expect(eventConditionMet(normal, openEv('BUSINESS_LICENSE', 1))).toBe(false); // normal 不要求
    expect(eventConditionMet(normal, openEv('CUSTOMS_REG', 3))).toBe(false);

    const hard = createTestState({ difficultyId: 'hard' }); // 要求全部四证
    expect(eventConditionMet(hard, openEv('BUSINESS_LICENSE', 1))).toBe(true);
    expect(eventConditionMet(hard, openEv('CUSTOMS_REG', 3))).toBe(true);

    const easy = createTestState({ difficultyId: 'easy' }); // 无要求
    expect(eventConditionMet(easy, openEv('SELLER_VERIFY', 0))).toBe(false);
  });

  it('openingCert 门控：已申请 / 已持有的证不再引导（含身份自带 preowned）', () => {
    const active = createTestState({ difficultyId: 'normal', certificates: [cert('SELLER_VERIFY', 'active')] });
    expect(eventConditionMet(active, openEv('SELLER_VERIFY', 0))).toBe(false);
    const applying = createTestState({ difficultyId: 'normal', certificates: [cert('SELLER_VERIFY', 'applying')] });
    expect(eventConditionMet(applying, openEv('SELLER_VERIFY', 0))).toBe(false);
    const hardPreowned = createTestState({ difficultyId: 'hard', certificates: [cert('BUSINESS_LICENSE', 'active')] });
    expect(eventConditionMet(hardPreowned, openEv('BUSINESS_LICENSE', 1))).toBe(false);
  });

  it('driveChainEvent：未开业时返回最早未办要求证，跳过已持有 / 非要求节点', () => {
    const normal = createTestState({ difficultyId: 'normal' }); // 0/2
    const ev = driveChainEvent(normal, 'OPENING_CHAIN', POOL);
    expect(ev?.id).toBe('evt_open_SELLER_VERIFY');

    // 要求证全办齐 -> 无 met 节点 -> null（链结束，等待切回身份链）
    const normalDone = createTestState({
      difficultyId: 'normal',
      certificates: [cert('SELLER_VERIFY', 'active'), cert('RECEIVING_ACCOUNT', 'active')],
    });
    expect(driveChainEvent(normalDone, 'OPENING_CHAIN', POOL)).toBeNull();

    // hard 自带营业执照（preowned active）-> 跳过该节点，仍返回其它未办要求证
    const hardPreowned = createTestState({ difficultyId: 'hard', certificates: [cert('BUSINESS_LICENSE', 'active')] });
    const ev2 = driveChainEvent(hardPreowned, 'OPENING_CHAIN', POOL);
    expect(ev2).not.toBeNull();
    expect(ev2?.id).not.toBe('evt_open_BUSINESS_LICENSE');
  });
});

// ============================================================
// 随机事件触发频率（Round 11 §3.2）
// probability 的语义是"当日触发概率"，不是"选哪个事件"的相对权重。
// 旧实现从不 gate 是否触发，只要有一个候选就必定弹窗——中后期十几条
// 事件同时满足条件，于是每天强制打断一次做选择题。
// ============================================================
describe('EventEngine · 随机事件降频', () => {
  const randomEv = (id: string, probability: number): GameEvent => ({
    id,
    title: 't',
    description: 'd',
    type: 'neutral',
    triggerCondition: { minDay: 1, probability },
    choices: [],
    cooldownDays: 0,
  });

  const fireRate = (pool: GameEvent[], trials = 4000): number => {
    const state = createTestState();
    let fired = 0;
    for (let i = 0; i < trials; i++) if (tryTriggerEvent(state, pool) !== null) fired++;
    return fired / trials;
  };

  it('probability 真正 gate 触发：8 条各 5% 只弹约 1/3 的天数，而不是天天弹', () => {
    // 并集概率 1 − 0.95^8 ≈ 0.34；旧实现恒等于 1.0
    const rate = fireRate(Array.from({ length: 8 }, (_, i) => randomEv(`evt_${i}`, 0.05)));
    expect(rate).toBeGreaterThan(0.2);
    expect(rate).toBeLessThan(0.5);
  });

  it('单条事件的触发率就是它自己的 probability', () => {
    expect(fireRate([randomEv('evt_single', 0.06)])).toBeCloseTo(0.06, 1);
  });

  it('可选事件再多也被上限压住（~2 天一次，不会退化成每日弹窗）', () => {
    const rate = fireRate(Array.from({ length: 20 }, (_, i) => randomEv(`evt_${i}`, 0.3)));
    expect(rate).toBeLessThanOrEqual(0.5);
  });

  it('没有候选事件时不触发', () => {
    expect(tryTriggerEvent(createTestState(), [])).toBeNull();
  });
});
