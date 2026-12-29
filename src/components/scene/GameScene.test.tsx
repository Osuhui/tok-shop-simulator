// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { GameScene } from './GameScene';
import { useGameStore } from '../../stores/gameStore';

describe('GameScene WebGL 降级', () => {
  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    useGameStore.setState({ activePanel: null });
  });

  it('WebGL 不可用时显示 2D 快捷入口，点击可打开对应面板', () => {
    render(<GameScene />);
    expect(screen.getByText('当前环境无法启用 3D 办公室')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '看板' }));
    expect(useGameStore.getState().activePanel).toBe('dashboard');
  });
});
