// @vitest-environment jsdom
// ============================================================
// UI 冒烟测试：保证"能渲染、能进游戏、3D 场景能挂载"
// 3D 场景用 mock 顶掉（jsdom 没有 WebGL）
// ============================================================
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';

vi.mock('../scene/GameScene', () => ({
  GameScene: () => <div data-testid="scene-mock" />,
}));

import App from '../../App';
import { useGameStore } from '../../stores/gameStore';

describe('App 冒烟', () => {
  beforeEach(() => {
    cleanup();
    useGameStore.setState({ gamePhase: 'menu' });
  });

  it('主菜单可渲染', () => {
    render(<App />);
    expect(screen.getAllByText(/TokShop/).length).toBeGreaterThan(0);
  });

  it('开局后进入游戏主界面（HUD + 看板 + 3D 占位）', async () => {
    useGameStore.getState().initNewGame({ identityId: 'entrepreneur', difficultyId: 'easy', region: 'SEA' });
    render(<App />);

    expect(await screen.findByText(/每日看板/)).toBeTruthy();
    expect(screen.getByText(/当前资金/)).toBeTruthy();
    expect(await screen.findByTestId('scene-mock')).toBeTruthy();
  });
});
