import { afterEach, describe, expect, it, vi } from 'vitest';
import { generateInitialState } from './stateFactory';

describe('stateFactory 确定性约束', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('生成开局状态不消耗 Math.random（避免破坏无头标定的确定性序列）', () => {
    const spy = vi.spyOn(Math, 'random');
    generateInitialState({ identityId: 'entrepreneur', difficultyId: 'easy', region: 'SEA' });
    expect(spy).not.toHaveBeenCalled();
  });

  it('每次生成不同的 runId，且格式稳定', () => {
    const a = generateInitialState();
    const b = generateInitialState();
    expect(a.runId).toBeTruthy();
    expect(b.runId).toBeTruthy();
    expect(a.runId).not.toBe(b.runId);
    expect(a.runId).toMatch(/^run-[a-z0-9]+-[a-z0-9]+$/);
  });
});
