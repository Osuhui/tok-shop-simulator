// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { createTestState } from '../../game/testFixtures';
import { useGameStore } from '../../stores/gameStore';
import { MarketingPanel } from '../panels/MarketingPanel';

describe('MarketingPanel', () => {
  beforeEach(() => {
    useGameStore.setState(createTestState({
      difficultyId: 'easy',
      player: { ...createTestState().player, shopLevel: 5, day: 10, gold: 10_000 },
      inventory: [{
        productId: 'prod_stanup_cup',
        quantity: 100,
        inboundQuantity: 0,
        warehouseType: 'self',
        isListed: true,
      }],
    }));
  });

  it('明确明日起生效，并分别展示订单与件数预期', () => {
    render(<MarketingPanel onClose={() => {}} />);

    expect(screen.getByText(/明日起持续 3 天/)).toBeInTheDocument();
    expect(screen.getAllByText('预计订单')).toHaveLength(2);
    expect(screen.getAllByText('预计件数')).toHaveLength(2);
    expect(screen.getByText(/自然流量 \+20%/)).toBeInTheDocument();
  });

  it('启动反馈明确次日生效', () => {
    render(<MarketingPanel onClose={() => {}} />);

    fireEvent.click(screen.getAllByRole('button', { name: '启动' })[0]);

    expect(screen.getByText('已投入 $100，明日起生效')).toBeInTheDocument();
    expect(useGameStore.getState().campaigns).toHaveLength(1);
  });

  it('进行中的活动有「停止」按钮：点一下即从活动列表移除并提示不退款', () => {
    useGameStore.setState({
      campaigns: [{ id: 'cmp-1', type: 'ads', spend: 100, startedDay: 10, durationDays: 3, monthly: false }],
    });
    render(<MarketingPanel onClose={() => {}} />);

    fireEvent.click(screen.getByRole('button', { name: '停止' }));

    expect(useGameStore.getState().campaigns).toHaveLength(0);
    expect(screen.getByText(/已停止活动：已投费用不退/)).toBeInTheDocument();
  });
});
