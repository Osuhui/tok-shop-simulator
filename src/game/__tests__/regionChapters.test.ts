// ============================================================
// 区域章节 / 身份专属结局 / 章节目标
// ============================================================
import { describe, expect, it } from 'vitest';
import { GOALS, getGoalForConfig } from '../data/goals';
import { REGION_CHAPTERS, getRegionChapter } from '../data/regionChapters';
import { IDENTITY_ENDINGS, buildEndingEpilogue } from '../data/endings';
import { generateInitialState } from '../stateFactory';
import { createTestState } from '../testFixtures';
import type { IdentityId, RegionId } from '../types';

describe('区域章节化', () => {
  it('三个地区各有章节标题、课题与经营提示，不是三套皮肤', () => {
    const ids: RegionId[] = ['SEA', 'UK', 'US'];
    const titles = ids.map((id) => REGION_CHAPTERS[id].title);
    const lessons = ids.map((id) => REGION_CHAPTERS[id].lesson);
    expect(new Set(titles).size).toBe(3);
    expect(new Set(lessons).size).toBe(3);
    expect(REGION_CHAPTERS.SEA.order).toBe(1);
    expect(REGION_CHAPTERS.UK.order).toBe(2);
    expect(REGION_CHAPTERS.US.order).toBe(3);
    for (const id of ids) expect(REGION_CHAPTERS[id].tips.length).toBeGreaterThanOrEqual(2);
    expect(getRegionChapter('unknown').title).toBe(REGION_CHAPTERS.SEA.title);
  });

  it('难度目标按章节区分；UK 保留原标定数字不变', () => {
    expect(getGoalForConfig('normal', 'UK')).toEqual(GOALS.normal);
    expect(getGoalForConfig('hard', 'UK')).toEqual(GOALS.hard);
    // 推荐新手局（SEA easy）目标不变
    expect(getGoalForConfig('easy', 'SEA')).toEqual(GOALS.easy);
    // SEA 是新手章节：同难度门槛更低；US 是大市场：normal/hard 净值门槛更高
    expect(getGoalForConfig('normal', 'SEA').netWorth).toBeLessThan(GOALS.normal.netWorth);
    expect(getGoalForConfig('normal', 'US').netWorth).toBeGreaterThan(GOALS.normal.netWorth);
    expect(getGoalForConfig('hard', 'US').netWorth).toBeGreaterThan(GOALS.hard.netWorth);
    const normalGoals = (['SEA', 'UK', 'US'] as RegionId[]).map((r) => getGoalForConfig('normal', r).netWorth);
    expect(new Set(normalGoals).size).toBe(3);
  });

  it('开局状态写入对应地区的章节目标', () => {
    expect(generateInitialState({ difficultyId: 'normal', region: 'SEA' }).goal).toEqual(getGoalForConfig('normal', 'SEA'));
    expect(generateInitialState({ difficultyId: 'normal', region: 'US' }).goal).toEqual(getGoalForConfig('normal', 'US'));
    expect(generateInitialState({ difficultyId: 'normal', region: 'UK' }).goal).toEqual(GOALS.normal);
  });
});

describe('身份 × 区域专属结局', () => {
  it('三个身份都有各自的成功/受挫结局文案', () => {
    for (const id of ['entrepreneur', 'veteran', 'student'] as IdentityId[]) {
      expect(IDENTITY_ENDINGS[id].title).toContain('结局');
      expect(IDENTITY_ENDINGS[id].success).not.toBe(IDENTITY_ENDINGS[id].setback);
    }
  });

  it('通关给出身份成功线 + 地区章节成功线；中途预览不给结局', () => {
    const state = createTestState({
      identityId: 'student',
      player: { ...createTestState().player, currentRegion: 'SEA' },
    });
    const win = buildEndingEpilogue(state, 'victory', 'S');
    expect(win?.identityLine).toBe(IDENTITY_ENDINGS.student.success);
    expect(win?.regionTitle).toContain('第一章');
    expect(win?.regionLine).toContain('低价市场');
    expect(buildEndingEpilogue(state, 'preview', undefined)).toBeUndefined();
  });

  it('未达标/超期切换为受挫线（同一身份与地区有专属建议）', () => {
    const state = createTestState({
      identityId: 'veteran',
      player: { ...createTestState().player, currentRegion: 'US' },
    });
    const lose = buildEndingEpilogue(state, 'deadline', 'D');
    expect(lose?.identityLine).toBe(IDENTITY_ENDINGS.veteran.setback);
    expect(lose?.regionLine).toContain('现金流');
    expect(lose?.regionTitle).toContain('第三章');
  });
});
