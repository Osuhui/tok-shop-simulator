// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { DayReceiptCard } from './DayReceiptCard';
import { useGameStore } from '../../../stores/gameStore';
import { createTestState } from '../../../game/testFixtures';

describe('DayReceiptCard 每日经营小票', () => {
  beforeEach(() => {
    const base = createTestState();
    useGameStore.setState({
      ...base,
      player: { ...base.player, day: 12 },
      cashLedger: [
        { day: 12, kind: 'orderRevenue', amount: 120 },
        { day: 12, kind: 'shipping', amount: -18 },
        { day: 12, kind: 'platformFee', amount: -6 },
      ],
    });
  });

  it('显示今日收入、支出与净利，展开后能看到明细', () => {
    render(<DayReceiptCard />);
    expect(screen.getByText('🧾 今日小票')).toBeInTheDocument();
    expect(screen.getByText('$120.00')).toBeInTheDocument();
    expect(screen.getByText('+$96.00')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '查看明细' }));
    expect(screen.getByText('订单回款')).toBeInTheDocument();
    expect(screen.getByText('运费')).toBeInTheDocument();
    expect(screen.getByText('平台佣金')).toBeInTheDocument();
    expect(screen.getByText('经营利润')).toBeInTheDocument();
  });

  it('可以切换到昨日小票；昨日无流水时给出说明', () => {
    render(<DayReceiptCard />);
    fireEvent.click(screen.getByRole('button', { name: '看昨日' }));
    expect(screen.getByText('🧾 昨日小票')).toBeInTheDocument();
    expect(screen.getByText('这一天还没有流水')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '查看明细' }));
    expect(screen.getByText(/这一天还没有现金流水/)).toBeInTheDocument();
  });
});
