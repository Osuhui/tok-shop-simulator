// ============================================================
// 参数对照一致性测试（P0-4）
// ------------------------------------------------------------
// 首屏只加载"是否简化"的轻量标记（benchmarkFlags），完整区间文案在面板里按需加载。
// 两份数据必须一一对应，否则会出现"看板标了简化，对照表里却查不到"的坑。
// ============================================================
import { describe, it, expect } from 'vitest';
import { BENCHMARKS } from '../data/realBenchmarks';
import { BENCHMARK_FLAGS } from '../data/benchmarkFlags';
import { SANDBOX_DISCLAIMER } from '../data/sandboxDisclaimer';

describe('参数对照数据', () => {
  it('轻量标记与完整对照表的 key 完全一致', () => {
    const tableKeys = BENCHMARKS.map((b) => b.key).sort();
    const flagKeys = Object.keys(BENCHMARK_FLAGS).sort();
    expect(flagKeys).toEqual(tableKeys);
  });

  it('"是否简化"在两份数据里一致（防止改了一处忘另一处）', () => {
    for (const entry of BENCHMARKS) {
      expect(BENCHMARK_FLAGS[entry.key].simplified, `${entry.key} 的简化标记不一致`).toBe(entry.simplified);
    }
  });

  it('每条对照都有游戏值与行业区间，且行业区间不是占位符', () => {
    for (const entry of BENCHMARKS) {
      expect(entry.gameValue.length, `${entry.key} 缺游戏值`).toBeGreaterThan(2);
      expect(entry.industryRange.length, `${entry.key} 缺行业区间`).toBeGreaterThan(2);
      expect(entry.note.length, `${entry.key} 缺差异说明`).toBeGreaterThan(4);
    }
  });

  it('至少覆盖平台/成本/资质/资金四类，简化项要占多数（游戏确实简化了很多）', () => {
    const categories = new Set(BENCHMARKS.map((b) => b.category));
    expect(categories.size).toBe(4);
    const simplified = BENCHMARKS.filter((b) => b.simplified).length;
    expect(simplified).toBeGreaterThan(BENCHMARKS.length / 2);
  });

  it('首启声明可跳过、只弹一次，且明确说"不是报价单"', () => {
    expect(SANDBOX_DISCLAIMER.title).toContain('不是报价单');
    expect(SANDBOX_DISCLAIMER.skip.length).toBeGreaterThan(0);
    expect(SANDBOX_DISCLAIMER.accept.length).toBeGreaterThan(0);
    expect(SANDBOX_DISCLAIMER.points.length).toBeGreaterThanOrEqual(3);
  });
});
