// @vitest-environment jsdom
// ============================================================
// 底部导航解锁测试（Round 11 §6.6）
// 守的是两条不变量，它们在过去三轮里反复被破坏：
//   A. 按钮亮 == 玩家真的能用这个功能（对着 gameStore 的实际校验断言）
//   B. 流程地图/横幅指向的下一步面板，永远不可能是锁着的
// 未解锁项必须折叠，不再铺一整排灰色按钮。
// ============================================================
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { BottomNav } from '../hud/BottomNav';
import {
  computeFlowPanels,
  isNavItemAvailable,
  navItemForPanel,
} from '../hud/navModel';
import { deriveFlow, FLOW_STEPS } from '../../game/systems/FlowMap';
import { isShopOpen } from '../../game/systems/OpeningSystem';
import { FEATURE_LEVEL } from '../../game/systems/featureGates';
import { ALL_L0 } from '../../game/data/difficulties';
import { useGameStore } from '../../stores/gameStore';
import { createTestState } from '../../game/testFixtures';
import type { Certificate, CertId, GameState } from '../../game/types';

function cert(id: CertId): Certificate {
  return { id, name: id, layer: 'L0', cost: 0, leadTimeDays: 1, status: 'active', unlocks: [] };
}

// 'hard' 会封锁到全部 L0 证件，直接用它派生，避免和开业规则脱节
const ALL_CERTS = ALL_L0.map(cert);

function makeState(overrides: Partial<GameState> = {}): GameState {
  return createTestState({ difficultyId: 'hard', ...overrides });
}

function player(overrides: Partial<GameState['player']> = {}): GameState['player'] {
  return { ...createTestState().player, ...overrides };
}

/** 导航解锁判定，和组件内部走的是同两个纯函数 */
function gateFor(state: GameState) {
  return {
    shopLevel: state.player.shopLevel,
    shopOpened: isShopOpen(state),
    flowPanels: computeFlowPanels(deriveFlow(state)),
  };
}

function available(state: GameState, panel: string): boolean {
  const item = navItemForPanel(panel);
  return item ? isNavItemAvailable(item, gateFor(state)) : false;
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  useGameStore.setState({ activePanel: null });
});

describe('A. 按钮亮了就必须能用（导航门槛 = 功能门槛）', () => {
  it('Day 30 但只有 Lv.1：员工导航不亮，且雇佣动作确实被拒', () => {
    const state = makeState({ player: player({ day: 30, shopLevel: 1 }) });
    expect(available(state, 'employees')).toBe(false);

    // 这一句才是本条回归的全部意义：导航说的等级和 store 校验的等级必须同源
    useGameStore.setState(state);
    const res = useGameStore.getState().hireEmployee('cs');
    expect(res.success).toBe(false);
    expect(res.message).toContain(`Lv.${FEATURE_LEVEL.hire}`);
  });

  it('达到 Lv.4 后员工导航亮起，点得开', () => {
    const state = makeState({ player: player({ day: 30, shopLevel: FEATURE_LEVEL.hire }) });
    expect(available(state, 'employees')).toBe(true);

    useGameStore.setState(state);
    render(<BottomNav />);
    fireEvent.click(screen.getByRole('button', { name: '更多功能' }));
    fireEvent.click(screen.getByRole('button', { name: '员工' }));
    expect(useGameStore.getState().activePanel).toBe('employees');
  });

  it('营销/研究的门槛与促销/研究动作一致', () => {
    const lv1 = makeState({ player: player({ shopLevel: 1 }) });
    expect(available(lv1, 'marketing')).toBe(false);
    expect(available(lv1, 'marketResearch')).toBe(false);

    const lv3 = makeState({ player: player({ shopLevel: FEATURE_LEVEL.research }) });
    expect(available(lv3, 'marketing')).toBe(true);
    expect(available(lv3, 'marketResearch')).toBe(true);
    expect(navItemForPanel('marketing')?.level).toBe(FEATURE_LEVEL.campaign);

    const lv2 = makeState({ player: player({ shopLevel: FEATURE_LEVEL.promotion }) });
    expect(available(lv2, 'marketing')).toBe(false);
  });

  it('开业前不铺出只有开业后才有意义的面板', () => {
    const state = makeState();
    expect(isShopOpen(state)).toBe(false);
    expect(available(state, 'loans')).toBe(false);
    expect(available(state, 'carrier')).toBe(false);

    const opened = makeState({ certificates: ALL_CERTS });
    expect(available(opened, 'loans')).toBe(true);
  });
});

describe('B. 流程指向的面板永远不锁', () => {
  it('任何进度下，"下一步"要跳的面板都是可用的', () => {
    const stages: GameState[] = [
      makeState(),
      makeState({ certificates: [cert('BUSINESS_LICENSE')] }),
      makeState({ certificates: ALL_CERTS }),
      makeState({
        certificates: ALL_CERTS,
        inventory: [{ productId: 'prod_stanup_cup', quantity: 20, inboundQuantity: 0, warehouseType: 'self', isListed: false } as never],
        workflowFlags: { platform_selected: true, sourcing_done: true },
      }),
      makeState({
        certificates: ALL_CERTS,
        inventory: [{ productId: 'prod_stanup_cup', quantity: 20, inboundQuantity: 0, warehouseType: 'self', isListed: true, sellingPrice: 30 } as never],
        workflowFlags: { platform_selected: true, sourcing_done: true, pricing_reviewed: true, listing_created: true },
        player: player({ currentRegion: 'UK', totalOrdersCompleted: 5, gold: 5000 }),
      }),
    ];

    for (const state of stages) {
      const next = deriveFlow(state).next;
      if (!next?.step.panel) continue;
      const item = navItemForPanel(next.step.panel);
      // 流程里出现、却不在导航中的面板（如结算报告）由横幅直接打开，跳过
      if (item) {
        expect({ stage: next.step.title, locked: !isNavItemAvailable(item, gateFor(state)) }).toEqual({
          stage: next.step.title,
          locked: false,
        });
      }
    }
  });

  it('流程地图的跳转目标一律不受等级/开业门槛限制（结构不变量）', () => {
    for (const step of FLOW_STEPS) {
      if (!step.panel) continue;
      const item = navItemForPanel(step.panel);
      if (!item) continue;
      expect(item.core || item.fromFlow).toBe(true);
    }
  });

  it('进入定价步时上架已可用（曾被阶段阶梯锁在首单之后）', () => {
    const state = makeState({
      certificates: ALL_CERTS,
      inventory: [{ productId: 'prod_stanup_cup', quantity: 20, inboundQuantity: 0, warehouseType: 'self', isListed: false, sellingPrice: 30 } as never],
      workflowFlags: { platform_selected: true, sourcing_done: true },
    });
    expect(deriveFlow(state).next?.step.id).toBe('pricing');
    expect(available(state, 'listing')).toBe(true);
    expect(available(state, 'unitEconomics')).toBe(true);
  });
});

describe('C. 主导航随主线逐步开放', () => {
  it('开业前不展示订单与物流，产生订单后再出现', () => {
    useGameStore.setState(makeState({ orders: [], workflowFlags: {}, inventory: [] }));
    render(<BottomNav />);

    expect(screen.getByRole('button', { name: '看板' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '选品' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: '订单' })).toBeNull();
    expect(screen.queryByRole('button', { name: '物流' })).toBeNull();

    cleanup();
    useGameStore.setState(makeState({ orders: [{ status: 'pending' } as never], workflowFlags: { listing_created: true } }));
    render(<BottomNav />);
    expect(screen.getByRole('button', { name: '订单' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '物流' })).toBeTruthy();
  });
});

describe('更多菜单承载次级功能', () => {
  it('底部只渲染主入口，其余功能收进更多菜单', () => {
    useGameStore.setState(makeState());
    render(<BottomNav />);

    expect(screen.getByRole('button', { name: '看板' }).hasAttribute('disabled')).toBe(false);
    expect(screen.queryByRole('button', { name: '存档' })).toBeNull();
    // 次级功能不再铺在底部
    expect(screen.queryByRole('button', { name: /员工/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /研究/ })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: '更多功能' }));
    expect(screen.getByRole('button', { name: '存档' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /员工/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /查看未解锁功能/ }));
    const locked = screen.getByRole('button', { name: /员工/ });
    expect(locked.hasAttribute('disabled')).toBe(true);
    expect(locked.textContent).toContain(`Lv.${FEATURE_LEVEL.hire}`);
  });

  it('展开后点未解锁按钮不会打开面板', () => {
    useGameStore.setState(makeState());
    render(<BottomNav />);
    fireEvent.click(screen.getByRole('button', { name: '更多功能' }));
    fireEvent.click(screen.getByRole('button', { name: /查看未解锁功能/ }));
    fireEvent.click(screen.getByRole('button', { name: /员工/ }));
    expect(useGameStore.getState().activePanel).toBeNull();
  });
});
