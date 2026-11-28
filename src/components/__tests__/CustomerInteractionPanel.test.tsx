// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CustomerInteractionPanel } from '../panels/CustomerInteractionPanel';
import { useGameStore } from '../../stores/gameStore';
import { createTestState } from '../../game/testFixtures';
import type { Review } from '../../game/types';

function review(id: string, overrides: Partial<Review> = {}): Review {
  return {
    id,
    orderId: `order-${id}`,
    sentiment: 'negative',
    day: 1,
    comment: `评价 ${id}`,
    ...overrides,
  };
}

beforeEach(() => {
  const base = createTestState();
  useGameStore.setState(createTestState({
    player: { ...base.player, day: 10, reputation: 50 },
    reviews: [
      ...Array.from({ length: 10 }, (_, i) => review(`negative-${i}`)),
      review('fresh-positive', { sentiment: 'positive', day: 10, comment: '新鲜好评' }),
    ],
  }));
});

afterEach(cleanup);

describe('CustomerInteractionPanel', () => {
  it('默认聚焦超时差评，解释处罚规则，手动回复后立即更新债务', () => {
    render(<CustomerInteractionPanel onClose={() => {}} />);

    expect(screen.getByText(/当前每天额外损失/)).toHaveTextContent('1 点声誉');
    expect(screen.getByText(/每 10 条超时差评每天 -1 声誉/)).toBeInTheDocument();
    expect(screen.getByText('超时差评 10')).toBeInTheDocument();
    expect(screen.queryByText('新鲜好评')).not.toBeInTheDocument();

    fireEvent.click(screen.getAllByRole('button', { name: '回复' })[0]);
    fireEvent.click(screen.getByRole('button', { name: /道歉安抚/ }));

    expect(screen.getByText('超时差评 9')).toBeInTheDocument();
    expect(screen.getByText(/暂无超时差评处罚/)).toBeInTheDocument();
    expect(useGameStore.getState().reviews.filter((item) => item.reply)).toHaveLength(1);
  });

  it('超过 50 条评价时仍展示并允许处理旧超时差评', () => {
    const oldOverdueReview = review('old-overdue', {
      day: 1,
      comment: '旧超时差评',
    });
    const newerReviews = Array.from({ length: 60 }, (_, i) => review(`newer-${i}`, {
      day: 8,
      comment: `未超时评价 ${i}`,
    }));
    useGameStore.setState({ reviews: [...newerReviews, oldOverdueReview] });

    render(<CustomerInteractionPanel onClose={() => {}} />);

    expect(screen.getByText('旧超时差评')).toBeInTheDocument();
    const replyButtons = screen.getAllByRole('button', { name: '回复' });
    expect(replyButtons).toHaveLength(1);

    fireEvent.click(replyButtons[0]);
    expect(screen.getByRole('heading', { name: '回复评价' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /道歉安抚/ }));

    expect(useGameStore.getState().reviews.find(item => item.id === oldOverdueReview.id)?.reply)
      .toBe('道歉安抚');
    expect(screen.queryByText('旧超时差评')).not.toBeInTheDocument();
  });

  it('弹窗打开后评价被外部回复时自动关闭，避免提交陈旧回复', () => {
    render(<CustomerInteractionPanel onClose={() => {}} />);

    fireEvent.click(screen.getAllByRole('button', { name: '回复' })[0]);
    expect(screen.getByRole('heading', { name: '回复评价' })).toBeInTheDocument();

    act(() => {
      useGameStore.setState(state => ({
        player: { ...state.player, day: 11 },
        reviews: state.reviews.map(item => item.id === 'negative-0'
          ? {
              ...item,
              reply: '道歉安抚',
              replyType: 'apologize',
              repliedAt: 11,
              replySource: 'employee',
            }
          : item),
      }));
    });

    expect(screen.queryByRole('heading', { name: '回复评价' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /道歉安抚/ })).not.toBeInTheDocument();
  });

  it('标识客服自动回复，避免玩家误以为是手动处理', () => {
    useGameStore.setState({
      reviews: [review('auto', {
        reply: '道歉安抚',
        replyType: 'apologize',
        repliedAt: 10,
        replySource: 'employee',
      })],
    });
    render(<CustomerInteractionPanel onClose={() => {}} />);

    fireEvent.click(screen.getByRole('button', { name: '已回复' }));
    expect(screen.getByText('✓ 客服已自动回复')).toBeInTheDocument();
  });
});
