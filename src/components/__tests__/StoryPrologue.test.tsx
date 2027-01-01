// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { StoryPrologue } from '../story/StoryPrologue';
import { buildPrologueScript } from '../../game/data/storyPrologue';

afterEach(() => cleanup());

describe('StoryPrologue 视觉小说序章', () => {
  it('按身份生成开场独白，并展示真实目标数字', () => {
    const veteran = buildPrologueScript({
      identityId: 'veteran',
      difficultyId: 'normal',
      regionId: 'UK',
      day: 1,
      startingCash: 5000,
      goal: { day: 180, shopLevel: 8, netWorth: 35000 },
    });
    const text = veteran.beats.map((beat) => {
      if (beat.kind === 'choice') return beat.prompt;
      return beat.text;
    }).join('\n');
    expect(text).toContain('十年展会');
    expect(text).toContain('$35,000');
    expect(veteran.locationLabel).toContain('英国站');
    expect(veteran.locationLabel).toContain('标准');
    expect(text).toContain('VAT 20%');

    // 三个地区章节的开场交代不同
    const regionText = (regionId: 'SEA' | 'UK' | 'US') =>
      buildPrologueScript({ identityId: 'entrepreneur', regionId, day: 1, startingCash: 12100 })
        .beats.map((b) => ('text' in b ? b.text : b.prompt)).join('\n');
    expect(regionText('SEA')).toContain('COD 拒收率 15%');
    expect(regionText('UK')).toContain('CE 合规');
    expect(regionText('US')).toContain('海外仓');

    const student = buildPrologueScript({
      identityId: 'student',
      difficultyId: 'easy',
      regionId: 'SEA',
      day: 1,
      startingCash: 3500,
    });
    expect(student.beats.map((b) => ('text' in b ? b.text : b.prompt)).join('\n')).toContain('毕业季');
  });

  it('选择会改变阿哲的回应，并最终触发 onFinish', () => {
    const onFinish = vi.fn();
    render(
      <StoryPrologue
        identityId="entrepreneur"
        difficultyId="easy"
        regionId="SEA"
        day={1}
        startingCash={12100}
        goal={{ day: 150, shopLevel: 6, netWorth: 12000 }}
        onFinish={onFinish}
      />,
    );

    expect(screen.getByTestId('story-prologue')).toBeTruthy();
    expect(screen.getByText(/序章 · 第一笔生意/)).toBeTruthy();

    // 一路点到出现第一个选项（身份独白、地区章节、阿哲登场都在选项之前）
    for (let i = 0; i < 12; i++) {
      if (screen.queryByRole('button', { name: /先把一单的账算清/ })) break;
      fireEvent.click(screen.getByRole('button', { name: /继续/ }));
    }
    fireEvent.click(screen.getByRole('button', { name: /先把一单的账算清/ }));
    expect(screen.getByText(/售价减进价只是毛利/)).toBeTruthy();
    expect(screen.getByText(/你选择了：先把一单的账算清/)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /继续/ }));
    fireEvent.click(screen.getByRole('button', { name: /继续/ }));
    fireEvent.click(screen.getByRole('button', { name: /继续/ }));
    fireEvent.click(screen.getByRole('button', { name: /去算第一笔账/ }));

    expect(onFinish).toHaveBeenCalledTimes(1);
  });

  it('可以跳过序章', () => {
    const onFinish = vi.fn();
    render(
      <StoryPrologue
        identityId="student"
        difficultyId="easy"
        regionId="SEA"
        day={1}
        startingCash={3500}
        onFinish={onFinish}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /跳过序章/ }));
    expect(onFinish).toHaveBeenCalledTimes(1);
  });
});
