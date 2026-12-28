// ============================================================
// 结局图鉴：9 个身份×地区组合，本地持久化且可容错
// ============================================================
import { describe, expect, it } from 'vitest';
import {
  ENDING_GALLERY,
  ENDING_GALLERY_KEY,
  loadUnlockedEndings,
  recordUnlockedEnding,
} from './EndingGallery';

function memoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
  };
}

describe('结局图鉴', () => {
  it('3 身份 × 3 地区共 9 格，每格有解锁提示与专属结局', () => {
    expect(ENDING_GALLERY).toHaveLength(9);
    expect(new Set(ENDING_GALLERY.map((entry) => entry.id)).size).toBe(9);
    for (const entry of ENDING_GALLERY) {
      expect(entry.hint).toContain(entry.identityName);
      expect(entry.line.length).toBeGreaterThan(10);
    }
  });

  it('通关记录只写入一次，并可读回本机收集进度', () => {
    const storage = memoryStorage();
    expect(loadUnlockedEndings(storage)).toEqual([]);

    const first = recordUnlockedEnding('student', 'SEA', storage);
    expect(first).toEqual(['student_SEA']);
    const again = recordUnlockedEnding('student', 'SEA', storage);
    expect(again).toEqual(['student_SEA']);
    expect(JSON.parse(storage.getItem(ENDING_GALLERY_KEY) ?? '[]')).toEqual(['student_SEA']);

    recordUnlockedEnding('veteran', 'US', storage);
    expect(loadUnlockedEndings(storage).sort()).toEqual(['student_SEA', 'veteran_US']);
  });

  it('损坏数据 / 未知组合会被忽略，存储异常不抛出', () => {
    const broken = {
      getItem: () => '{not json',
      setItem: () => {
        throw new Error('quota');
      },
    };
    expect(loadUnlockedEndings(broken)).toEqual([]);
    expect(recordUnlockedEnding('entrepreneur', 'SEA', broken)).toEqual([]);

    const unknown = memoryStorage();
    expect(recordUnlockedEnding('entrepreneur', 'MARS', unknown)).toEqual([]);
    expect(loadUnlockedEndings(unknown)).toEqual([]);
  });
});
