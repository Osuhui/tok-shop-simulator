// @vitest-environment jsdom
import { render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { FinancePanel } from '../panels/FinancePanel';
import { useGameStore } from '../../stores/gameStore';
import { createTestState, makeTestOrder } from '../../game/testFixtures';

describe('FinancePanel 待回款', () => {
  beforeEach(() => {
    useGameStore.setState(createTestState({
      player: { ...createTestState().player, day: 10, gold: 10000 },
      orders: [],
    }));
  });

  it('无未支付已发货订单时显示空态', () => {
    useGameStore.setState({
      orders: [
        makeTestOrder({ status: 'pending', paid: false, expectedPaymentDay: 12 }),
        makeTestOrder({ status: 'shipped', paid: true, expectedPaymentDay: 13 }),
        makeTestOrder({ status: 'delivered', paid: true, expectedPaymentDay: 14 }),
      ],
    });

    render(<FinancePanel onClose={() => {}} />);

    expect(screen.getByText('暂无待回款订单')).toBeInTheDocument();
    expect(screen.queryByText(/预计 Day/)).not.toBeInTheDocument();
    expect(within(screen.getByText('已发货待回款').parentElement!).getByText('$0.00')).toBeInTheDocument();
  });

  it('汇总三种运输状态未支付订单，并显示预计到账范围与最近天数', () => {
    useGameStore.setState({
      orders: [
        makeTestOrder({ orderId: 'S', status: 'shipped', totalAmount: 100, expectedPaymentDay: 15 }),
        makeTestOrder({ orderId: 'T', status: 'inTransit', totalAmount: 200, expectedPaymentDay: 12 }),
        makeTestOrder({ orderId: 'D', status: 'delivered', totalAmount: 300, expectedPaymentDay: 14 }),
        makeTestOrder({ orderId: 'P', status: 'pending', totalAmount: 400, expectedPaymentDay: 11 }),
        makeTestOrder({ orderId: 'PAID', status: 'delivered', paid: true, totalAmount: 500, expectedPaymentDay: 13 }),
      ],
    });

    render(<FinancePanel onClose={() => {}} />);

    expect(screen.getByText('$600.00')).toBeInTheDocument();
    expect(screen.getByText('预计 Day 12–15 到账（最近 2 天后）')).toBeInTheDocument();
    expect(screen.queryByText('暂无待回款订单')).not.toBeInTheDocument();
  });
});

describe('FinancePanel 近期流水', () => {
  beforeEach(() => {
    useGameStore.setState(createTestState({
      player: { ...createTestState().player, day: 10, gold: 10000 },
      cashLedger: [],
    }));
  });

  it('有流水时按时间倒序显示科目与金额', () => {
    useGameStore.setState(createTestState({
      player: { ...createTestState().player, day: 10, gold: 10000 },
      cashLedger: [
        { day: 9, kind: 'sourcing', amount: -500, label: 'Stan-Up' },
        { day: 10, kind: 'orderRevenue', amount: 320 },
        { day: 10, kind: 'upgrade', amount: -600, label: '升级 Lv.3' },
      ],
    }));

    render(<FinancePanel onClose={() => {}} />);

    expect(screen.getByText(/近期流水/)).toBeInTheDocument();
    expect(screen.getByText(/采购 · Stan-Up/)).toBeInTheDocument();
    expect(screen.getByText(/订单回款/)).toBeInTheDocument();
    expect(screen.getByText(/店铺升级 · 升级 Lv.3/)).toBeInTheDocument();
    expect(screen.getByText('−$600.00')).toBeInTheDocument();
    expect(screen.getByText('+$320.00')).toBeInTheDocument();
  });

  it('没有流水时显示空态', () => {
    render(<FinancePanel onClose={() => {}} />);
    expect(screen.getByText('暂无流水。')).toBeInTheDocument();
  });

  it('同日同科目合并展示：批量运费不再刷屏，回款与采购仍可见', () => {
    useGameStore.setState(createTestState({
      player: { ...createTestState().player, day: 10, gold: 10000 },
      cashLedger: [
        { day: 10, kind: 'shipping', amount: -5.99, label: 'ORG-1' },
        { day: 10, kind: 'shipping', amount: -5.99, label: 'ORG-2' },
        { day: 10, kind: 'shipping', amount: -5.99, label: 'ORG-3' },
        { day: 10, kind: 'orderRevenue', amount: 300, label: 'ORD-1' },
        { day: 9, kind: 'sourcing', amount: -500, label: 'Stan-Up' },
      ],
    }));

    render(<FinancePanel onClose={() => {}} />);

    expect(screen.getByText(/运费\s*×3/)).toBeInTheDocument();
    expect(screen.getByText('−$17.97')).toBeInTheDocument();
    expect(screen.getByText(/订单回款 · ORD-1/)).toBeInTheDocument();
    expect(screen.getByText(/采购 · Stan-Up/)).toBeInTheDocument();
    expect(screen.queryByText(/ORG-2/)).not.toBeInTheDocument();
  });
});
