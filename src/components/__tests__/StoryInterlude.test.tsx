// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { StoryInterlude } from '../story/StoryInterlude';
import { buildInterludeScript, pickInterludeId } from '../../game/data/storyInterludes';

afterEach(() => cleanup());

const plainText = (id: 'act1' | 'act2' | 'act3', regionId: 'SEA' | 'UK' | 'US' = 'SEA') =>
  buildInterludeScript({ interludeId: id, identityId: 'entrepreneur', regionId, day: 12 })
    .beats.map((beat) => ('text' in beat ? beat.text : beat.prompt))
    .join('\n');

describe('幕间小剧场脚本', () => {
  it('三幕分别带出阿哲与兰姐的个人线，并都带一个选择', () => {
    const act1 = buildInterludeScript({ interludeId: 'act1', identityId: 'entrepreneur', regionId: 'SEA', day: 12 });
    const act2 = buildInterludeScript({ interludeId: 'act2', identityId: 'entrepreneur', regionId: 'SEA', day: 60 });
    const act3 = buildInterludeScript({ interludeId: 'act3', identityId: 'entrepreneur', regionId: 'SEA', day: 120 });

    expect(act1.beats.length).toBeGreaterThanOrEqual(5);
    expect(act2.beats.length).toBeGreaterThanOrEqual(5);
    expect(act3.beats.length).toBeGreaterThanOrEqual(5);
    expect(act1.beats.some((beat) => beat.kind === 'choice')).toBe(true);
    expect(act2.beats.some((beat) => beat.kind === 'choice')).toBe(true);
    expect(act3.beats.some((beat) => beat.kind === 'choice')).toBe(true);
  });

  it('阿哲在第三幕收束「带路人」的身份，兰姐把工厂排期交给主角', () => {
    const text = plainText('act3');
    expect(text).toContain('差不多该撤了');
    expect(text).toContain('订单再大，也要给明天留口气');
  });

  it('地区章节的开场白随地区变化（东南亚 / 英国 / 美国）', () => {
    expect(plainText('act1', 'SEA')).toContain('COD 拒收率 15%');
    expect(plainText('act1', 'UK')).toContain('VAT 20%');
    expect(plainText('act1', 'US')).toContain('海外仓');
    expect(plainText('act2', 'SEA')).toContain('尾程运费');
    expect(plainText('act2', 'UK')).toContain('合规就是门票');
    expect(plainText('act2', 'US')).toContain('回款慢');
  });

  it('主角称呼随身份变化（老周 / 小满）', () => {
    const veteran = buildInterludeScript({ interludeId: 'act1', identityId: 'veteran', regionId: 'SEA', day: 12 });
    const entrepreneur = buildInterludeScript({ interludeId: 'act1', identityId: 'entrepreneur', regionId: 'SEA', day: 12 });
    expect(veteran.beats.map((b) => ('text' in b ? b.text : b.prompt)).join('\n')).toContain('老周');
    expect(entrepreneur.beats.map((b) => ('text' in b ? b.text : b.prompt)).join('\n')).toContain('小满');
  });

  it('触发顺序：第一章确认 → 第一幕；第一次危机 → 第二幕；路线抉择 → 第三幕；看过后不重复', () => {
    const base = {
      tutorialAllDone: true,
      tutorialAckRunId: 'r1',
      runKey: 'r1',
      storyLog: [] as { nodeId: string }[],
      interludesSeen: [] as string[],
    };
    expect(pickInterludeId(base)).toBe('act1');
    expect(pickInterludeId({ ...base, tutorialAckRunId: null })).toBeNull();
    expect(pickInterludeId({ ...base, tutorialAllDone: false })).toBeNull();
    expect(pickInterludeId({ ...base, interludesSeen: ['r1:act1'] })).toBeNull();

    expect(pickInterludeId({ ...base, storyLog: [{ nodeId: 'act1_first_crisis' }] })).toBe('act2');
    expect(pickInterludeId({
      ...base,
      storyLog: [{ nodeId: 'act1_first_crisis' }],
      interludesSeen: ['r1:act1', 'r1:act2'],
    })).toBeNull();
    expect(pickInterludeId({
      ...base,
      storyLog: [{ nodeId: 'act1_first_crisis' }, { nodeId: 'act2_fork' }],
      interludesSeen: ['r1:act1', 'r1:act2'],
    })).toBe('act3');
    // 旧存档在第三幕：只补播最新的第三幕，不倒回去补第一幕
    expect(pickInterludeId({
      ...base,
      tutorialAckRunId: null,
      storyLog: [{ nodeId: 'act2_fork' }],
    })).toBe('act3');
  });
});

describe('StoryInterlude 组件', () => {
  it('渲染幕间标题与立绘，跳过会直接结束', () => {
    const onFinish = vi.fn();
    render(
      <StoryInterlude
        interludeId="act1"
        identityId="entrepreneur"
        regionId="SEA"
        day={12}
        onFinish={onFinish}
      />,
    );
    expect(screen.getByTestId('story-interlude')).toBeTruthy();
    expect(screen.getByText(/第一幕 · 起步/)).toBeTruthy();
    expect(screen.getByRole('img', { name: '阿哲立绘' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '跳过' }));
    expect(onFinish).toHaveBeenCalledTimes(1);
  });

  it('兰姐的回合由兰姐回应，选完可走完到「回到经营」', () => {
    const onFinish = vi.fn();
    render(
      <StoryInterlude
        interludeId="act2"
        identityId="entrepreneur"
        regionId="SEA"
        day={60}
        onFinish={onFinish}
      />,
    );

    for (let i = 0; i < 12; i++) {
      if (screen.queryByRole('button', { name: /我会提前报计划/ })) break;
      fireEvent.click(screen.getByRole('button', { name: /继续/ }));
    }
    fireEvent.click(screen.getByRole('button', { name: /我会提前报计划/ }));
    expect(screen.getByText(/这句话比一箱样品值钱/)).toBeTruthy();
    expect(screen.getByText(/你选择了：我会提前报计划/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /回到经营/ }));
    expect(onFinish).toHaveBeenCalledTimes(1);
  });
});
