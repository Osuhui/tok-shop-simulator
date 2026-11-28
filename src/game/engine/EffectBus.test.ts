import { describe, it, expect } from 'vitest';
import { applyCommand, applyCommands } from './EffectBus';
import { createTestState } from '../testFixtures';
import type { GameState } from '../types';

describe('EffectBus', () => {
  it('gold：累加并四舍五入', () => {
    const s = createTestState({ player: { ...createTestState().player, gold: 1000 } });
    const next = applyCommand(s, { type: 'gold', value: 12.345 });
    expect(next.player.gold).toBeCloseTo(1012.35, 2);
  });

  it('healthScore：限制在 0-5', () => {
    const s = createTestState({ player: { ...createTestState().player, healthScore: 4.9 } });
    expect(applyCommand(s, { type: 'healthScore', value: 1 }).player.healthScore).toBe(5);
    expect(applyCommand(s, { type: 'healthScore', value: -99 }).player.healthScore).toBe(0);
  });

  it('reputation：限制在 0-100', () => {
    const s = createTestState({ player: { ...createTestState().player, reputation: 95 } });
    expect(applyCommand(s, { type: 'reputation', value: 50 }).player.reputation).toBe(100);
    expect(applyCommand(s, { type: 'reputation', value: -999 }).player.reputation).toBe(0);
  });

  it('inventory：按 productId 调增减', () => {
    const s = createTestState({
      inventory: [{ productId: 'p1', quantity: 10, warehouseType: 'self' } as any],
    });
    const next = applyCommand(s, { type: 'inventory', target: 'p1', value: -3 });
    expect(next.inventory[0].quantity).toBe(7);
  });

  it('inventory：target=all 会清空所有现货', () => {
    const s = createTestState({
      inventory: [
        { productId: 'p1', quantity: 10, warehouseType: 'self' } as any,
        { productId: 'p2', quantity: 5, warehouseType: 'self' } as any,
      ],
    });
    const next = applyCommand(s, { type: 'inventory', target: 'all', value: -999 });
    expect(next.inventory.map((item) => item.quantity)).toEqual([0, 0]);
  });

  it('pact：写入不可逆契约与生效日', () => {
    const s = createTestState({ player: { ...createTestState().player, day: 90 } });
    const next = applyCommand(s, {
      type: 'pact',
      pact: { kind: 'investor', share: 0.3, note: '融资' },
    });
    expect(next.pact).toEqual({ kind: 'investor', share: 0.3, note: '融资', sinceDay: 90 });
  });

  it('grantCertificate：写入/更新为 active', () => {
    let s: GameState = createTestState();
    s = applyCommand(s, { type: 'grantCertificate', certId: 'CE' });
    expect(s.certificates).toHaveLength(1);
    expect(s.certificates[0]).toMatchObject({ id: 'CE', status: 'active' });
  });

  it('sendMessage：前置一条通知', () => {
    const s = createTestState();
    const next = applyCommand(s, { type: 'sendMessage', from: '海关', title: '扣货通知', body: '缺少CE' });
    expect(next.notifications).toHaveLength(1);
    expect(next.notifications[0].title).toBe('扣货通知');
  });

  it('applyCommands：顺序执行多条', () => {
    const s = createTestState({ player: { ...createTestState().player, gold: 500, reputation: 0 } });
    const next = applyCommands(s, [
      { type: 'gold', value: 100 },
      { type: 'reputation', value: 10 },
    ]);
    expect(next.player.gold).toBe(600);
    expect(next.player.reputation).toBe(10);
  });

  it('rule：带 days 的规则按日过期，不带 days 的（audit_risk）视为永不过期', () => {
    const s = createTestState({ player: { ...createTestState().player, day: 10 } });

    // 带时限：untilDay = 10 + 30
    const timed = applyCommand(s, {
      type: 'rule',
      rule: { kind: 'traffic_mult', mult: 0.8, days: 30 },
    });
    expect(timed.activeRules[0].untilDay).toBe(40);

    // audit_risk 结构里没有 days，不能被算成 NaN（NaN 会让规则永远"已过期"却仍留在数组里）
    const audit = applyCommand(s, { type: 'rule', rule: { kind: 'audit_risk', delta: 0.1 } });
    expect(Number.isNaN(audit.activeRules[0].untilDay)).toBe(false);
    expect(audit.activeRules[0].untilDay).toBe(Number.POSITIVE_INFINITY);
  });
});
