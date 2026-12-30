import { describe, expect, it } from 'vitest';
import { createTestState } from '../testFixtures';
import {
  BEST_RECORDS_KEY,
  evaluateRunClose,
  getBestRecord,
  isBetterRecord,
  listBestRecords,
  type RunRecord,
} from './RunHistory';

function memoryStorage() {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value); },
    dump: () => data,
  };
}

function victoryState(overrides: Partial<Parameters<typeof createTestState>[0]> = {}) {
  const base = createTestState();
  return createTestState({
    identityId: 'entrepreneur',
    difficultyId: 'easy',
    player: { ...base.player, currentRegion: 'SEA', day: 80, shopLevel: 6, gold: 18000 },
    goal: { day: 150, shopLevel: 6, netWorth: 12000, label: '稳健经营：第 150 天前做到 Lv.6、净资产 $12,000' },
    endReason: 'victory',
    cashLedger: [],
    inventory: [],
    loans: [],
    ...overrides,
  });
}

function sampleRecord(overrides: Partial<RunRecord> = {}): RunRecord {
  return {
    configKey: 'entrepreneur|easy|SEA',
    identityId: 'entrepreneur',
    difficultyId: 'easy',
    regionId: 'SEA',
    identityName: '辞职创业者',
    difficultyName: '轻松',
    regionName: '东南亚',
    goalLabel: '目标',
    outcome: 'victory',
    endReason: 'victory',
    grade: 'A',
    day: 80,
    goalDay: 150,
    netWorth: 15000,
    targetNetWorth: 12000,
    shopLevel: 6,
    targetShopLevel: 6,
    totalRevenue: 1000,
    notPerfect: true,
    finishEfficiency: 0.47,
    finishedAt: 1000,
    ...overrides,
  };
}

describe('通关闭环：最佳纪录', () => {
  it('首次通关记录最佳，并给出首次通关的结果', () => {
    const storage = memoryStorage();
    const result = evaluateRunClose(victoryState(), 123456, storage);
    expect(result).not.toBeNull();
    expect(result!.firstClear).toBe(true);
    expect(result!.isNewBest).toBe(true);
    expect(result!.previousBest).toBeNull();
    expect(result!.current.grade).toBe('A');
    expect(result!.current.netWorth).toBeGreaterThan(12000);
    expect(getBestRecord('entrepreneur', 'easy', 'SEA', storage)?.day).toBe(80);
    expect(JSON.parse(storage.dump().get(BEST_RECORDS_KEY) ?? '{}')).toHaveProperty('entrepreneur|easy|SEA');
  });

  it('第二局更好的成绩刷新最佳，并保留旧最佳用于比较', () => {
    const storage = memoryStorage();
    evaluateRunClose(victoryState(), 1000, storage);
    const base = createTestState();
    const better = victoryState({
      player: { ...base.player, currentRegion: 'SEA', day: 60, shopLevel: 7, gold: 26000 },
    });
    const result = evaluateRunClose(better, 2000, storage);
    expect(result!.isNewBest).toBe(true);
    expect(result!.previousBest?.day).toBe(80);
    expect(result!.current.day).toBe(60);
    expect(result!.headline).toContain('刷新');
    expect(getBestRecord('entrepreneur', 'easy', 'SEA', storage)?.day).toBe(60);
    expect(listBestRecords(storage)).toHaveLength(1);
  });

  it('同一配置下更差的成绩不覆盖最佳，且提示未打破记录', () => {
    const storage = memoryStorage();
    const base = createTestState();
    evaluateRunClose(
      victoryState({ player: { ...base.player, currentRegion: 'SEA', day: 75, shopLevel: 7, gold: 30000 } }),
      1000,
      storage,
    );
    const worse = evaluateRunClose(
      victoryState({ player: { ...base.player, currentRegion: 'SEA', day: 90, shopLevel: 6, gold: 16000 } }),
      2000,
      storage,
    );
    expect(worse!.isNewBest).toBe(false);
    expect(worse!.headline).toContain('还没被打破');
    expect(getBestRecord('entrepreneur', 'easy', 'SEA', storage)?.day).toBe(75);
  });

  it('失败不会写入最佳，但仍给出重玩词条', () => {
    const storage = memoryStorage();
    const failed = victoryState({ endReason: 'bankrupt', goal: undefined });
    const result = evaluateRunClose(failed, 1000, storage);
    expect(result!.current.outcome).toBe('failure');
    expect(result!.isNewBest).toBe(false);
    expect(storage.dump().get(BEST_RECORDS_KEY)).toBeUndefined();
    expect(result!.modifiers.map((m) => m.id)).toContain('same_config_retry');
    expect(result!.headline).toContain('没有通关');
  });

  it('非终局原因（preview/undefined）不产生记录', () => {
    const storage = memoryStorage();
    expect(evaluateRunClose(victoryState({ endReason: undefined }), 1000, storage)).toBeNull();
    expect(storage.dump().size).toBe(0);
  });

  it('不同配置互不干扰，最佳按配置分开存储', () => {
    const storage = memoryStorage();
    evaluateRunClose(victoryState(), 1000, storage);
    const base = createTestState();
    evaluateRunClose(
      victoryState({
        difficultyId: 'normal',
        player: { ...base.player, currentRegion: 'UK', day: 120, shopLevel: 8, gold: 50000 },
        goal: { day: 180, shopLevel: 8, netWorth: 35000, label: '标准目标' },
      }),
      2000,
      storage,
    );
    expect(listBestRecords(storage)).toHaveLength(2);
    expect(getBestRecord('entrepreneur', 'easy', 'SEA', storage)).not.toBeNull();
    expect(getBestRecord('entrepreneur', 'normal', 'UK', storage)).not.toBeNull();
    expect(getBestRecord('entrepreneur', 'hard', 'US', storage)).toBeNull();
  });

  it('比较函数先看等级、再看净资产、再看天数', () => {
    const a = sampleRecord();
    expect(isBetterRecord(a, null)).toBe(true);
    expect(isBetterRecord(sampleRecord({ shopLevel: 7 }), a)).toBe(true);
    expect(isBetterRecord(sampleRecord({ netWorth: 20000 }), a)).toBe(true);
    expect(isBetterRecord(sampleRecord({ day: 60 }), a)).toBe(true);
    expect(isBetterRecord(sampleRecord({ shopLevel: 5 }), a)).toBe(false);
    expect(isBetterRecord(sampleRecord(), { ...a, day: 80 })).toBe(false);
  });

  it('损坏的最佳纪录文件会被安全忽略', () => {
    const storage = memoryStorage();
    storage.setItem(BEST_RECORDS_KEY, '{bad json');
    expect(listBestRecords(storage)).toEqual([]);
    storage.setItem(BEST_RECORDS_KEY, '{"x":{"configKey":"x","netWorth":"no"}}');
    expect(listBestRecords(storage)).toEqual([]);
    const result = evaluateRunClose(victoryState(), 1000, storage);
    expect(result!.firstClear).toBe(true);
  });

  it('重玩词条会按成绩给出不同建议', () => {
    const storage = memoryStorage();
    // 只满足通关线的最低配置：评级不是 S，且通关日落在期限后半段
    const ordinary = victoryState({
      player: {
        ...createTestState().player,
        currentRegion: 'SEA',
        day: 120,
        shopLevel: 6,
        gold: 7000,
      },
    });
    const result = evaluateRunClose(ordinary, 1000, storage);
    expect(result!.current.grade).not.toBe('S');
    expect(result!.modifiers.map((m) => m.id)).toEqual(
      expect.arrayContaining(['restart_same', 'switch_config', 'pursue_s', 'faster_finish']),
    );
    expect(result!.modifiers.find((m) => m.id === 'pursue_s')?.available).toBe(true);
    expect(result!.modifiers.find((m) => m.id === 'faster_finish')?.available).toBe(true);

    // 远高于通关线、很早通关：S 级词条与更早通关词条都应标记为已完成（不可再选）
    const perfect = victoryState({
      player: {
        ...createTestState().player,
        currentRegion: 'SEA',
        day: 40,
        shopLevel: 10,
        gold: 100000,
      },
    });
    const perfectResult = evaluateRunClose(perfect, 2000, storage);
    expect(perfectResult!.current.grade).toBe('S');
    expect(perfectResult!.modifiers.find((m) => m.id === 'pursue_s')?.available).toBe(false);
    expect(perfectResult!.modifiers.find((m) => m.id === 'faster_finish')?.available).toBe(false);
  });

  it('同一局重复进入结算页不会重复写入或覆盖最佳成绩', () => {
    const storage = memoryStorage();
    const state = victoryState({ runId: 'run-fixed-1' });
    const first = evaluateRunClose(state, 1000, storage);
    const second = evaluateRunClose(state, 2000, storage);
    expect(first!.isNewBest).toBe(true);
    expect(first!.sameRun).toBe(false);
    expect(second!.sameRun).toBe(true);
    expect(second!.isNewBest).toBe(false);
    expect(second!.headline).toContain('已记入最佳纪录');
    expect(getBestRecord('entrepreneur', 'easy', 'SEA', storage)?.finishedAt).toBe(1000);
  });
});
