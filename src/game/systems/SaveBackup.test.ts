// ============================================================
// 存档备份：导出 / 导入 JSON、版本迁移、持久化字段完整性
// ============================================================
import { beforeEach, describe, expect, it, vi } from 'vitest';

const idbStore = new Map<string, unknown>();
vi.mock('idb-keyval', () => ({
  get: async (key: string) => idbStore.get(key),
  set: async (key: string, value: unknown) => {
    idbStore.set(key, value);
  },
  del: async (key: string) => {
    idbStore.delete(key);
  },
  keys: async () => Array.from(idbStore.keys()),
}));

import {
  SaveSystem,
  exportSaveText,
  importSaveText,
  migrateState,
  requestPersistentStorage,
  CURRENT_VERSION,
} from './SaveSystem';
import { generateInitialState } from '../stateFactory';
import { pickGameState } from '../systems/StateSnapshot';

describe('存档备份导入导出', () => {
  beforeEach(() => {
    idbStore.clear();
  });

  it('保存并导出后，导入到新槽位能保留 relationProgress 等状态', async () => {
    const state = generateInitialState({ identityId: 'entrepreneur', difficultyId: 'easy', region: 'SEA' });
    state.player.day = 37;
    state.player.gold = 4321;
    state.relationProgress = { supplier_paid: 25, inner_healthy_days: 3 };

    expect(await SaveSystem.save(1, state, '测试档')).toBe(true);
    const text = await exportSaveText(1);
    expect(text).toBeTruthy();

    const result = await importSaveText(2, text!);
    expect(result.ok).toBe(true);

    const loaded = await SaveSystem.load(2);
    expect(loaded?.state.player.day).toBe(37);
    expect(loaded?.state.player.gold).toBe(4321);
    expect(loaded?.state.relationProgress).toEqual({ supplier_paid: 25, inner_healthy_days: 3 });
    expect(loaded?.version).toBe(CURRENT_VERSION);
  });

  it('兼容直接导出的裸 GameState JSON，并补齐缺失字段', async () => {
    const raw = generateInitialState({ identityId: 'student', difficultyId: 'normal', region: 'UK' });
    const legacy = JSON.parse(JSON.stringify(raw)) as Record<string, unknown>;
    delete legacy.relationProgress;
    delete legacy.storyFlags;
    delete legacy.metricsHistory;

    const result = await importSaveText(3, JSON.stringify(legacy));
    expect(result.ok).toBe(true);
    const loaded = await SaveSystem.load(3);
    expect(loaded?.state.relationProgress).toEqual({});
    expect(loaded?.state.storyFlags).toEqual({});
    expect(loaded?.state.metricsHistory).toBeDefined();
  });

  it('拒绝无效 JSON 和非存档 JSON，不破坏已有槽位', async () => {
    expect((await importSaveText(1, '{bad json')).ok).toBe(false);
    expect((await importSaveText(1, JSON.stringify({ hello: 'world' }))).ok).toBe(false);
    expect((await importSaveText(1, 'null')).ok).toBe(false);

    const state = generateInitialState();
    await SaveSystem.save(1, state, '保留档');
    expect((await SaveSystem.load(1))?.slotName).toBe('保留档');
  });

  it('导出不存在的槽位返回 null', async () => {
    expect(await exportSaveText(9)).toBeNull();
  });

  it('requestPersistentStorage 在无 navigator.storage 环境下安全返回 false', async () => {
    expect(await requestPersistentStorage()).toBe(false);
  });
});

describe('持久化字段完整性', () => {
  it('pickGameState 不应漏掉初始状态里的字段（endReason 除外）', () => {
    const initial = generateInitialState();
    const picked = pickGameState({ ...initial, endReason: undefined });

    const missing = Object.keys(initial).filter(
      (key) => key !== 'endReason' && !(key in picked),
    );
    expect(missing).toEqual([]);
    expect(picked.relationProgress).toBeDefined();
  });

  it('migrateState 保留已有的 relationProgress，缺失时补空对象', () => {
    const raw = generateInitialState();
    raw.relationProgress = { platform_paid: 40 };
    expect(migrateState(raw).relationProgress).toEqual({ platform_paid: 40 });

    delete raw.relationProgress;
    expect(migrateState(raw).relationProgress).toEqual({});
  });
});
