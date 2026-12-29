import { describe, expect, it } from 'vitest';
import { getIdentityRule } from './identityRules';

describe('身份规则文案', () => {
  it('每个身份都有独立标题与完整规则', () => {
    const rules = (['entrepreneur', 'veteran', 'student'] as const).map(getIdentityRule);
    expect(new Set(rules.map((r) => r.title)).size).toBe(3);
    for (const rule of rules) {
      expect(rule.rule.length).toBeGreaterThan(10);
      expect(rule.tagline.length).toBeGreaterThan(5);
      expect(rule.watchout.length).toBeGreaterThan(5);
    }
  });

  it('创业者的启动贷款与还款日必须写进规则', () => {
    const rule = getIdentityRule('entrepreneur');
    expect(rule.rule).toContain('启动贷款 $3,000');
    expect(rule.rule).toContain('Day 90');
    expect(rule.rule).toContain('$3,200');
    expect(rule.watchout).toContain('Day 90');
  });

  it('老手的采购折扣和学生的达人加成直接来自配置', () => {
    expect(getIdentityRule('veteran').rule).toContain('采购成本 ×0.9');
    expect(getIdentityRule('student').rule).toContain('达人合作意愿 +20%');
    expect(getIdentityRule('student').rule).toContain('启动金 $3,500');
  });
});
