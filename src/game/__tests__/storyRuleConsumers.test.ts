import { describe, expect, it } from 'vitest';
import { applyCommand } from '../engine/EffectBus';
import { cleanupExpiredRules, isRuleActive } from '../engine/StoryDirector';
import { INFLUENCERS } from '../data/influencers';
import { getProduct } from '../data/products';
import { AffiliateSystem } from '../systems/AffiliateSystem';
import { startCampaign } from '../systems/MarketingSystem';
import { createTestState } from '../testFixtures';
import { useGameStore } from '../../stores/gameStore';

const PRODUCT_ID = 'prod_stanup_cup';

function stateWithRule(rule: Parameters<typeof applyCommand>[1] & { type: 'rule' }) {
  const base = createTestState();
  return applyCommand(
    createTestState({ player: { ...base.player, day: 10 } }),
    rule,
  );
}

describe('剧情规则消费端', () => {
  it('untilDay 使用首个不再生效的目标日语义', () => {
    const state = stateWithRule({
      type: 'rule',
      rule: { kind: 'supply_block', days: 2 },
    });

    expect(state.activeRules[0].untilDay).toBe(12);
    expect(isRuleActive(state, 'supply_block', undefined, 10)).toBe(true);
    expect(isRuleActive(state, 'supply_block', undefined, 11)).toBe(true);
    expect(isRuleActive(state, 'supply_block', undefined, 12)).toBe(false);
    expect(cleanupExpiredRules({
      ...state,
      player: { ...state.player, day: 12 },
    }).activeRules).toEqual([]);
  });

  it('action_lock 按 scope 生效', () => {
    const state = stateWithRule({
      type: 'rule',
      rule: { kind: 'action_lock', scope: 'marketing', days: 2 },
    });

    expect(isRuleActive(state, 'action_lock', 'marketing')).toBe(true);
    expect(isRuleActive(state, 'action_lock', 'affiliate')).toBe(false);
  });

  it('营销锁定期间拒绝启动且不扣款，到期日恢复', () => {
    const state = stateWithRule({
      type: 'rule',
      rule: { kind: 'action_lock', scope: 'marketing', days: 2 },
    });
    const goldBefore = state.player.gold;

    const blocked = startCampaign(state, 'ads', 200, 10);
    expect(blocked.error).toContain('锁定');
    expect(blocked.state).toBe(state);
    expect(blocked.state.campaigns).toEqual([]);
    expect(blocked.state.player.gold).toBe(goldBefore);

    const allowed = startCampaign(state, 'ads', 200, 12);
    expect(allowed.error).toBeUndefined();
    expect(allowed.state.campaigns).toHaveLength(1);
    expect(allowed.state.player.gold).toBe(goldBefore - 200);
  });

  it('达人锁定期间拒绝合作且不生成订单', () => {
    const state = stateWithRule({
      type: 'rule',
      rule: { kind: 'action_lock', scope: 'affiliate', days: 2 },
    });

    const result = AffiliateSystem.initiateCooperation(
      INFLUENCERS[0],
      getProduct(PRODUCT_ID)!,
      0.2,
      state,
    );

    expect(result.success).toBe(false);
    expect(result.ordersGenerated).toEqual([]);
    expect(result.message).toContain('锁定');
  });

  it('Store 达人入口在锁定期间不触发合作失败冷却', () => {
    const state = stateWithRule({
      type: 'rule',
      rule: { kind: 'action_lock', scope: 'affiliate', days: 2 },
    });
    useGameStore.setState(state);
    const statusBefore = useGameStore.getState().influencers[0].status;

    const result = useGameStore.getState().initiateAffiliate(
      INFLUENCERS[0].id,
      PRODUCT_ID,
      0.2,
    );

    expect(result.success).toBe(false);
    expect(result.message).toContain('锁定');
    expect(useGameStore.getState().influencers[0].status).toBe(statusBefore);
  });

  it('Store 采购入口在供应链封锁期间拒绝且不改变库存或金币', () => {
    const blockedState = stateWithRule({
      type: 'rule',
      rule: { kind: 'supply_block', days: 2 },
    });
    useGameStore.setState(blockedState);
    const inventoryBefore = useGameStore.getState().inventory;
    const goldBefore = useGameStore.getState().player.gold;

    const blocked = useGameStore.getState().purchaseProduct(PRODUCT_ID, 1, 'self');
    expect(blocked.success).toBe(false);
    expect(blocked.error).toContain('封锁');
    expect(useGameStore.getState().inventory).toBe(inventoryBefore);
    expect(useGameStore.getState().player.gold).toBe(goldBefore);

    useGameStore.setState({ player: { ...blockedState.player, day: 12 } });
    const allowed = useGameStore.getState().purchaseProduct(PRODUCT_ID, 1, 'self');
    expect(allowed.success).toBe(true);
    expect(useGameStore.getState().inventory[0].inboundQuantity).toBe(1);
    expect(useGameStore.getState().player.gold).toBeLessThan(goldBefore);
  });
});
