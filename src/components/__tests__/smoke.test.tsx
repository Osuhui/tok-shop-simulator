// @vitest-environment jsdom
// ============================================================
// UI 冒烟测试：保证"能渲染、能进游戏、3D 场景能挂载"
// 3D 场景用 mock 顶掉（jsdom 没有 WebGL）
// ============================================================
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';

vi.mock('../scene/GameScene', () => ({
  GameScene: () => <div data-testid="scene-mock" />,
}));

import App from '../../App';
import { useGameStore } from '../../stores/gameStore';
import { useUIStore } from '../../stores/uiStore';
import { createTestState, makeTestOrder } from '../../game/testFixtures';

describe('App 冒烟', () => {
  beforeEach(() => {
    cleanup();
    localStorage.clear();
    useGameStore.setState({ gamePhase: 'menu', activePanel: null });
    // uiStore 是模块级状态，测试之间要显式复位（localStorage.clear 不会回滚内存里的值）
    useUIStore.setState({
      onboardingSeen: false,
      sandboxDisclaimerSeen: false,
      flowIntroSeen: false,
      prologueRunId: null,
      tutorialDoneAckRunId: null,
      interludesSeen: [],
      showNotifications: false,
      showSettings: false,
    });
  });

  it('主菜单可渲染', () => {
    render(<App />);
    expect(screen.getAllByText(/TokShop/).length).toBeGreaterThan(0);
  });

  it('开局后进入游戏主界面（HUD + 看板 + 3D 占位）', async () => {
    useGameStore.getState().initNewGame({ identityId: 'entrepreneur', difficultyId: 'easy', region: 'SEA' });
    render(<App />);

    expect(await screen.findByText(/每日看板/)).toBeTruthy();
    expect(screen.getByLabelText('当前资金')).toBeTruthy();
    expect(await screen.findByTestId('scene-mock')).toBeTruthy();
  });

  it('看板顶部有主线任务，能点开完整流程地图', async () => {
    useGameStore.getState().initNewGame({ identityId: 'entrepreneur', difficultyId: 'easy', region: 'SEA' });
    render(<App />);

    // 跳过第一屏序章，看板仍在背后可直接操作
    fireEvent.click(screen.getByRole('button', { name: /跳过序章/ }));

    expect(await screen.findByText(/主线任务/)).toBeTruthy();
    fireEvent.click(screen.getByText(/查看 7 步新手路线/));

    expect(await screen.findByText(/流程完成度/)).toBeTruthy();
  });

  it('底部导航可以打开"算账"与"流程"面板（导航项与 store 字段不再错位）', async () => {
    useGameStore.getState().initNewGame({ identityId: 'entrepreneur', difficultyId: 'easy', region: 'SEA' });
    render(<App />);

    // 先看完第一屏视觉小说序章，回到普通游戏界面
    fireEvent.click(screen.getByRole('button', { name: /跳过序章/ }));

    fireEvent.click(await screen.findByLabelText('更多功能'));
    fireEvent.click(await screen.findByLabelText('算账'));
    expect(await screen.findByText(/单位经济卡|仓库里还没有商品/)).toBeTruthy();
    cleanup();

    render(<App />);
    fireEvent.click(await screen.findByLabelText('更多功能'));
    fireEvent.click(await screen.findByLabelText('流程'));
    expect(await screen.findByText(/开店流程地图/)).toBeTruthy();
  });

  it('通知中心分组显示待处理、经营流水和已读，并使用游戏日', async () => {
    useUIStore.setState({
      onboardingSeen: true,
      sandboxDisclaimerSeen: true,
      flowIntroSeen: true,
      showNotifications: true,
    });
    useGameStore.getState().initNewGame({ identityId: 'entrepreneur', difficultyId: 'easy', region: 'SEA' });
    useGameStore.setState({
      notifications: [
        { id: 'W', title: '库存警告', message: '补货', type: 'warning', timestamp: Date.now(), day: 8, read: false },
        { id: 'S', title: '发货汇总', message: '2 单', type: 'info', timestamp: Date.now(), day: 7, read: false },
        { id: 'R', title: '旧消息', message: '已处理', type: 'success', timestamp: Date.now(), day: 6, read: true },
      ],
    });

    render(<App />);

    expect(await screen.findByRole('heading', { name: '待处理' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '经营流水' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '已读' })).toBeInTheDocument();
    expect(screen.getByText('Day 8')).toBeInTheDocument();
    expect(screen.getByText('Day 6')).toBeInTheDocument();
  });

  it('首启顺序：引导与声明都看过之后，展示主线任务而不自动弹流程地图', async () => {
    useUIStore.setState({ onboardingSeen: true, sandboxDisclaimerSeen: true, flowIntroSeen: false });
    useGameStore.getState().initNewGame({ identityId: 'entrepreneur', difficultyId: 'easy', region: 'SEA' });
    render(<App />);

    expect(await screen.findByText(/主线任务/)).toBeTruthy();
    expect(screen.queryByText(/流程完成度/)).toBeNull();
    expect(useUIStore.getState().flowIntroSeen).toBe(true);

    cleanup();
    useGameStore.setState({ activePanel: 'dashboard' });
    render(<App />);
    expect(await screen.findByText(/主线任务/)).toBeTruthy();
    expect(screen.queryByText(/流程完成度/)).toBeNull();
  });

  it('第一章确认完成后自动播放第一幕幕间小剧场，跳过即标记已看', async () => {
    const base = createTestState({
      runId: 'run-act1-interlude',
      player: { ...createTestState().player, day: 8 },
      orders: [makeTestOrder({ status: 'delivered' })],
      cashLedger: [{ day: 8, kind: 'orderRevenue', amount: 120 }],
      workflowFlags: {
        platform_selected: true,
        pricing_reviewed: true,
        sourcing_done: true,
        listing_created: true,
      },
    });
    useGameStore.setState(base);
    useUIStore.setState({
      onboardingSeen: true,
      sandboxDisclaimerSeen: true,
      flowIntroSeen: true,
      prologueRunId: 'run-act1-interlude',
      tutorialDoneAckRunId: 'run-act1-interlude',
      interludesSeen: [],
    });

    render(<App />);
    expect(await screen.findByTestId('story-interlude')).toBeTruthy();
    expect(screen.getByText(/第一幕 · 起步/)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '跳过' }));
    await waitFor(() => expect(screen.queryByTestId('story-interlude')).toBeNull());
    expect(useUIStore.getState().interludesSeen).toContain('run-act1-interlude:act1');
  });
});
