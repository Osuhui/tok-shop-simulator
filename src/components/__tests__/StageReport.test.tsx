// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { createTestState } from '../../game/testFixtures';
import type { GameState, MetricHistory } from '../../game/types';
import { StageReport } from '../panels/StageReport';
import { ENDING_GALLERY_KEY } from '../../game/systems/EndingGallery';

function stateWithMetrics(metricsHistory: MetricHistory): GameState {
  return createTestState({
    player: { ...createTestState().player, day: 137 },
    metricsHistory,
    reviews: [
      { id: 'R1', orderId: 'O1', sentiment: 'negative', day: 50, comment: '慢' },
      { id: 'R2', orderId: 'O2', sentiment: 'negative', day: 50, comment: '破损' },
      { id: 'R3', orderId: 'O3', sentiment: 'positive', day: 51, comment: '好' },
    ],
  });
}

describe('StageReport 统计口径', () => {
  it('跨窗口使用真实游戏日，并按净利润而不是营收选最佳一天', () => {
    const state = stateWithMetrics({
      days: [108, 109, 110],
      netWorth: [1000, 900, 800],
      revenue: [10_000, 9000, 8000],
      expense: [9500, 1000, 9000],
      orders: [10, 9, 8],
    });

    render(<StageReport state={state} onContinue={() => {}} onRestart={() => {}} />);

    expect(screen.getByText(/近 30 天经营利润最高的一天是第 109 天，当日经营利润 \+\$8,000/)).toBeInTheDocument();
  });

  it('通关回顾页显示终局评价与真实剧情选择（而不是裸节点 id 或中途预览）', () => {
    localStorage.clear();
    const base = createTestState();
    const state: GameState = createTestState({
      player: { ...base.player, day: 90, gold: 1500, shopLevel: 2 },
      goal: { day: 180, shopLevel: 2, netWorth: 1000, label: '目标' },
      endReason: 'victory',
      storyLog: [
        { nodeId: 'act1_first_crisis', choiceId: 'accept_fine', day: 20, act: 1, snapshot: { netWorth: 800, reputation: 45, gold: 600 } },
        { nodeId: 'act2_fork', choiceId: 'steady', day: 45, act: 2, snapshot: { netWorth: 1200, reputation: 50, gold: 900 } },
        { nodeId: 'act3_choice', choiceId: 'investor', day: 88, act: 3, snapshot: { netWorth: 1500, reputation: 55, gold: 1500 } },
      ],
    });

    render(<StageReport state={state} onContinue={() => {}} onRestart={() => {}} />);

    expect(screen.getByText(/终局评价/)).toBeInTheDocument();
    expect(screen.getByText(/第 20 天 · 第一次危机：认罚止损/)).toBeInTheDocument();
    expect(screen.getByText(/第 45 天 · 发展路线抉择：稳健路线/)).toBeInTheDocument();
    expect(screen.getByText(/第 88 天 · 终局抉择：接受融资/)).toBeInTheDocument();
    // 通关会记入结局图鉴（身份 × 地区）
    expect(JSON.parse(localStorage.getItem(ENDING_GALLERY_KEY) ?? '[]')).toContain('entrepreneur_SEA');
  });

  it('通关回顾展开显示完整故事线，并过滤结算流程节点', () => {
    localStorage.clear();
    const base = createTestState();
    const state: GameState = createTestState({
      player: { ...base.player, day: 90, gold: 1500, shopLevel: 2 },
      endReason: 'victory',
      storyLog: [
        { nodeId: 'act1_first_crisis', choiceId: 'accept_fine', day: 20, act: 1, snapshot: { netWorth: 800, reputation: 45, gold: 600 } },
        { nodeId: 'sup_short_ship', choiceId: 'deposit', day: 30, act: 2, snapshot: { netWorth: 900, reputation: 48, gold: 700 } },
        { nodeId: 'act2_fork', choiceId: 'steady', day: 45, act: 2, snapshot: { netWorth: 1200, reputation: 50, gold: 900 } },
        { nodeId: 'act3_choice', choiceId: 'investor', day: 88, act: 3, snapshot: { netWorth: 1500, reputation: 55, gold: 1500 } },
        { nodeId: 'end_echo', choiceId: 'view', day: 90, act: 4, snapshot: { netWorth: 1500, reputation: 55, gold: 1500 } },
      ],
    });

    const { container } = render(<StageReport state={state} onContinue={() => {}} onRestart={() => {}} />);

    expect(screen.getByText('📖 本局完整故事线（4 个节点）')).toBeInTheDocument();
    const text = container.textContent ?? '';
    expect(text).toContain('供应短缺');
    expect(text).toContain('第 30 天');
    expect(text).not.toContain('查看经营回顾');
  });

  it('旧指标没有日期时按当前游戏日回推窗口起点', () => {
    const state = stateWithMetrics({
      netWorth: [100, 90, 80],
      revenue: [100, 200, 300],
      expense: [50, 100, 400],
      orders: [1, 2, 3],
    });

    render(<StageReport state={state} onContinue={() => {}} onRestart={() => {}} />);

    expect(screen.getByText(/近 30 天经营利润最高的一天是第 136 天，当日经营利润 \+\$100/)).toBeInTheDocument();
  });

  it('全部亏损或持平时不展示盈利日', () => {
    const state = stateWithMetrics({
      days: [1, 2],
      netWorth: [100, 90],
      revenue: [100, 200],
      expense: [100, 250],
      orders: [1, 2],
    });

    render(<StageReport state={state} onContinue={() => {}} onRestart={() => {}} />);

    expect(screen.queryByText(/经营利润最高的一天/)).toBeNull();
  });

  it('展示真实利润日，差评按条数统计', () => {
    const state = stateWithMetrics({
      days: [108, 109, 110],
      netWorth: [1000, 900, 800],
      revenue: [10_000, 9000, 8000],
      expense: [9500, 1000, 9000],
      orders: [10, 9, 8],
    });

    render(<StageReport state={state} onContinue={() => {}} onRestart={() => {}} />);

    expect(screen.getByText(/近 30 天经营利润最高的一天是第 109 天，当日经营利润 \+\$8,000/)).toBeInTheDocument();
    expect(screen.getByText(/累计收到 2 条差评/)).toBeInTheDocument();
    expect(screen.queryByText(/差评拖累过.*天/)).toBeNull();
  });
});
