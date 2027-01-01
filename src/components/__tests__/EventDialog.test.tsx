// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { EventDialog } from '../panels/EventDialog';
import { useGameStore } from '../../stores/gameStore';
import { createTestState } from '../../game/testFixtures';
import { open_entrepreneur, toGameEvent } from '../../game/data/storyNodes';

describe('EventDialog 速度保持', () => {
  beforeEach(() => {
    useGameStore.setState({
      ...createTestState({ difficultyId: 'easy' }),
      gamePhase: 'event',
      gameSpeed: '8x',
      activeEvent: toGameEvent(open_entrepreneur),
    });
  });

  it('主线剧情节点用视觉小说舞台呈现（立绘 + 旁白 + 选项仍可点）', () => {
    render(<EventDialog />);
    expect(screen.getByTestId('story-event-view')).toBeTruthy();
    expect(screen.getByRole('img', { name: '小满立绘' })).toBeTruthy();
    expect(screen.getByText(/主线剧情 · 第 1 幕/)).toBeTruthy();
    expect(screen.getByText('旁白')).toBeTruthy();
  });

  it('事件结算后保留玩家选择的速度，不被重置成 1x', () => {
    render(<EventDialog />);

    fireEvent.click(screen.getByText(/公积金全押/));

    const after = useGameStore.getState();
    expect(after.gamePhase).toBe('playing');
    expect(after.gameSpeed).toBe('8x');
  });
});
