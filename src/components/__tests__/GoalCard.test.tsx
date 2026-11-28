// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { GoalCard } from '../panels/dashboard/GoalCard';
import { createTestState } from '../../game/testFixtures';

const basePlayer = createTestState().player;
const goal = { day: 30, shopLevel: 5, netWorth: 10000, label: '测试目标' };

function renderGoal(shopLevel: number, netWorth: number) {
  return render(
    <GoalCard
      player={{ ...basePlayer, shopLevel }}
      goal={goal}
      netWorth={netWorth}
      netWorthHistory={undefined}
    />,
  );
}

describe('GoalCard 阶段性反馈', () => {
  it('仅净资产达标时提示继续提升店铺等级', () => {
    renderGoal(4, 10000);

    expect(screen.getByRole('status')).toHaveTextContent('净资产已达标，继续提升店铺等级');
  });

  it('仅店铺等级达标时提示继续积累净资产', () => {
    renderGoal(5, 8000);

    expect(screen.getByRole('status')).toHaveTextContent('店铺等级已达标，继续积累净资产');
  });

  it('两项均达标时提示等待终局/剧情', () => {
    renderGoal(5, 10000);

    expect(screen.getByRole('status')).toHaveTextContent('目标已达成，等待终局/剧情');
  });
});
