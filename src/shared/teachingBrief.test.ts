import { describe, expect, it } from 'vitest';
import type { StudentReport } from './studentReport';
import { buildTeachingBrief, TEACHING_PLAYBOOK } from './teachingBrief';

function makeReport(overrides: Partial<StudentReport> = {}): StudentReport {
  return {
    schema: 'tokshop.student-report.v1',
    exportedAt: '2026-12-30T00:00:00.000Z',
    appVersion: '2.1.0',
    student: { name: '测试同学', classCode: 'SEA-1' },
    run: {
      day: 80,
      goalDay: 150,
      goalLabel: '稳健经营',
      goalAchieved: true,
      endReason: 'victory',
      endReasonLabel: '达成目标',
      grade: 'A',
      gradeLabel: '目标达成',
      headline: '没有明显问题',
      identityId: 'entrepreneur',
      identityName: '辞职创业者',
      difficultyId: 'easy',
      difficultyName: '轻松',
      regionId: 'SEA',
      regionName: '东南亚',
      netWorth: 15000,
      targetNetWorth: 12000,
      cash: 9000,
      shopLevel: 6,
      targetShopLevel: 6,
      reputation: 60,
      healthScore: 4.5,
      totalOrders: 30,
      completedOrders: 29,
      totalRevenue: 12000,
      negativeReviews: 1,
      totalReviews: 20,
      negativeReviewRate: 0.05,
      totalFines: 0,
      overdueCancelled: 0,
      codRejected: 0,
      pendingReceivable: 1000,
      inventoryValue: 3000,
      keyChoices: '',
      attributions: [],
    },
    ...overrides,
  };
}

function withIssue(id: string, symptom: string, root = '', severity: 'critical' | 'warning' = 'warning'): StudentReport {
  const report = makeReport();
  return {
    ...report,
    run: {
      ...report.run,
      attributions: [{ id, symptom, direct: '直接原因', root, evidence: '证据', severity }],
    },
  };
}

describe('课堂讲评提纲', () => {
  it('零份成绩单也能安全返回，不编造建议', () => {
    const brief = buildTeachingBrief([]);
    expect(brief.totalReports).toBe(0);
    expect(brief.topics).toEqual([]);
    expect(brief.overview).toContain('还没有导入成绩单');
    expect(brief.closing).toBe('');
  });

  it('按人数排序并只取前三个问题，同一份成绩单重复 id 只计一次', () => {
    const reports: StudentReport[] = [
      withIssue('below_breakeven', '3 个商品亏损', '没算保本价', 'critical'),
      {
        ...withIssue('below_breakeven', '3 个商品亏损', '没算保本价', 'critical'),
        student: { name: '另一同学', classCode: 'SEA-1' },
      },
      withIssue('overdue_cancel', '3 张订单超时取消', '在途没算可售', 'critical'),
      withIssue('high_fines', '累计被罚 $100', '违规词'),
      withIssue('bad_reviews', '差评率 30%', '描述不符'),
    ];
    // 第一份报告里再塞一条重复 id，不应被计两次
    reports[0].run.attributions.push({
      id: 'below_breakeven',
      symptom: '重复',
      direct: '',
      root: '',
      evidence: '',
      severity: 'warning',
    });
    const brief = buildTeachingBrief(reports);
    expect(brief.totalReports).toBe(5);
    expect(brief.topics).toHaveLength(3);
    expect(brief.topics[0]).toMatchObject({ id: 'below_breakeven', count: 2, severity: 'critical' });
    expect(brief.topics.map((t) => t.id)).toEqual(['below_breakeven', 'overdue_cancel', 'bad_reviews']);
    expect(brief.topics[0].boardPrompt).toContain('每卖一件');
    expect(brief.topics[0].classAction).toContain('保本价');
    expect(brief.topics[0].sampleRoot).toBe('没算保本价');
    expect(brief.overview).toContain('最集中的问题是');
    expect(brief.overview).toContain('2/5');
  });

  it('讲评提纲文本包含数据概览、根因、提问、练习与下一步', () => {
    const reports = [withIssue('dead_stock', '仓里压了 200 件货', '选品失误', 'warning')];
    const brief = buildTeachingBrief(reports);
    expect(brief.text).toContain('TokShop 课堂讲评提纲');
    expect(brief.text).toContain('导入成绩单：1 份');
    expect(brief.text).toContain('重点讲评问题');
    expect(brief.text).toContain('根因：选品失误');
    expect(brief.text).toContain('课堂提问：');
    expect(brief.text).toContain('课堂练习：');
    expect(brief.text).toContain('下一步安排');
    expect(brief.text).toContain('不含学生姓名与个人信息');
    // 提纲里不出现具体学生姓名
    expect(brief.text).not.toContain('测试同学');
  });

  it('未知问题 id 能降级成通用课堂提问，不抛错', () => {
    const reports = [withIssue('mystery_issue', '未知问题', '未知根因', 'critical')];
    const brief = buildTeachingBrief(reports);
    expect(brief.topics[0].id).toMatch(/^mystery_issue/);
    expect(brief.topics[0].classAction).toMatch(/归因报告/);
    expect(brief.topics[0].boardPrompt).toMatch(/未知根因/);
  });

  it('通关率低时建议先集体讲评；通关率高时建议分层任务', () => {
    const failed = withIssue('bankrupt_cashflow', '现金撑不住了', '账期没留缓冲', 'critical');
    failed.run.goalAchieved = false;
    failed.run.endReason = 'bankrupt';
    failed.run.endReasonLabel = '资金链断裂';
    const low = buildTeachingBrief([failed, failed, failed]);
    expect(low.closing).toContain('先集体讲评');

    const passed = makeReport();
    const high = buildTeachingBrief([passed, passed, passed, { ...passed, student: { name: 'b', classCode: 'x' } }]);
    expect(high.closing).toContain('分层任务');
  });

  it('playbook 覆盖所有已知归因规则 id', () => {
    expect(Object.keys(TEACHING_PLAYBOOK)).toEqual(
      expect.arrayContaining([
        'health_zero_closed',
        'bankrupt_cashflow',
        'cash_runway',
        'deadline_target',
        'overdue_cancel',
        'high_fines',
        'bad_reviews',
        'tax_risk',
        'below_breakeven',
        'below_real_margin',
        'dead_stock',
      ]),
    );
    for (const item of Object.values(TEACHING_PLAYBOOK)) {
      expect(item.boardPrompt.length).toBeGreaterThan(4);
      expect(item.classAction.length).toBeGreaterThan(4);
    }
  });
});
