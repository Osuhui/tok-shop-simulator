import { describe, expect, it } from 'vitest';
import { deriveTutorial, TUTORIAL_STEPS } from './Tutorial';
import { addCash } from '../engine/cash';
import { createTestState, makeTestOrder } from '../testFixtures';

describe('Tutorial 新手引导（第一笔生意）', () => {
  it('新开局从「确认售价」开始，6 步都没有完成', () => {
    const state = createTestState();
    const progress = deriveTutorial(state);
    expect(progress.total).toBe(6);
    expect(progress.completed).toBe(0);
    expect(progress.current?.id).toBe('price');
    expect(progress.allDone).toBe(false);
    expect(TUTORIAL_STEPS.map((s) => s.id)).toEqual([
      'price', 'order', 'ship', 'payment', 'restock', 'list',
    ]);
  });

  it('按真实经营动作逐步推进：定价 → 有订单 → 发货 → 回款 → 补货 → 上架', () => {
    let state = createTestState();

    state = { ...state, workflowFlags: { ...state.workflowFlags, pricing_reviewed: true } };
    expect(deriveTutorial(state).current?.id).toBe('order');

    state = { ...state, orders: [makeTestOrder({ status: 'pending' })] };
    expect(deriveTutorial(state).current?.id).toBe('ship');

    state = { ...state, orders: [makeTestOrder({ status: 'shipped' })] };
    expect(deriveTutorial(state).current?.id).toBe('payment');

    state = addCash(state, 20, 'orderRevenue', { label: 'T1' });
    expect(deriveTutorial(state).current?.id).toBe('restock');

    state = { ...state, workflowFlags: { ...state.workflowFlags, sourcing_done: true } };
    expect(deriveTutorial(state).current?.id).toBe('list');

    state = { ...state, workflowFlags: { ...state.workflowFlags, listing_created: true } };
    const done = deriveTutorial(state);
    expect(done.allDone).toBe(true);
    expect(done.current).toBeNull();
    expect(done.completed).toBe(6);
  });

  it('跳过前面步骤也能正确对账：只按未完成项定位当前步骤', () => {
    // 例如旧存档已经有回款但没有 pricing_reviewed 标记
    const state = addCash(createTestState(), 20, 'orderRevenue', { label: 'T1' });
    const progress = deriveTutorial(state);
    expect(progress.current?.id).toBe('price');
    expect(progress.steps.find((s) => s.id === 'payment')?.done).toBe(true);
  });

  it('每步都带有可执行的引导文案与主按钮', () => {
    for (const step of TUTORIAL_STEPS) {
      expect(step.title.length).toBeGreaterThan(0);
      expect(step.mentorLine.length).toBeGreaterThan(0);
      expect(step.why.length).toBeGreaterThan(0);
      expect(step.actionLabel.length).toBeGreaterThan(0);
      // 只有等待时间的两步不打开面板
      if (step.id === 'order' || step.id === 'payment') {
        expect(step.panel).toBeNull();
      } else {
        expect(step.panel).not.toBeNull();
      }
    }
  });
});
