import { describe, expect, it } from 'vitest';
import { createTestState } from '../game/testFixtures';
import { buildStudentReport } from '../game/systems/StudentReport';
import {
  aggregateReports,
  buildClassCsv,
  parseStudentReportJson,
  STUDENT_REPORT_SCHEMA,
  type StudentReport,
} from './studentReport';

describe('学生成绩单生成', () => {
  it('从终局状态生成可解析的成绩单，默认匿名且不带个人信息', () => {
    const base = createTestState();
    const state = createTestState({
      player: { ...base.player, day: 45, gold: 5200, shopLevel: 7, totalOrdersCompleted: 18, totalRevenue: 4200 },
      identityId: 'student',
      difficultyId: 'easy',
      endReason: 'victory',
      gamePhase: 'victory',
      goal: { day: 150, shopLevel: 6, netWorth: 12000, label: '稳健经营：第 150 天前做到 Lv.6、净资产 $12,000' },
    });
    const report = buildStudentReport(state, {}, new Date('2026-12-29T00:00:00.000Z'));

    expect(report.schema).toBe(STUDENT_REPORT_SCHEMA);
    expect(report.student).toEqual({ name: '匿名学生', classCode: '' });
    expect(report.run.identityName).toBe('大学生创业');
    expect(report.run.difficultyName).toBe('轻松');
    expect(report.run.regionId).toBe('SEA');
    expect(report.run.endReason).toBe('victory');
    expect(report.run.goalAchieved).toBe(true);
    expect(report.run.day).toBe(45);
    expect(report.run.goalDay).toBe(150);
    expect(report.run.netWorth).toBeGreaterThanOrEqual(0);
    expect(report.run.attributions.every((a) => a.symptom.length > 0)).toBe(true);

    const parsed = parseStudentReportJson(JSON.stringify(report));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.report.student.name).toBe('匿名学生');
      expect(parsed.report.run.endReason).toBe('victory');
      expect(parsed.report.run.grade).toBe(report.run.grade);
    }
  });

  it('保留学生填写的昵称与班级码并裁剪首尾空白', () => {
    const state = createTestState({ endReason: 'deadline', goal: { day: 150, shopLevel: 6, netWorth: 12000, label: '目标' } });
    const report = buildStudentReport(state, { studentName: '  小明  ', classCode: ' SEA-2026A ' });
    expect(report.student.name).toBe('小明');
    expect(report.student.classCode).toBe('SEA-2026A');
    expect(report.run.goalAchieved).toBe(false);
    expect(report.run.endReason).toBe('deadline');
  });
});

describe('成绩单解析与班级汇总', () => {
  const makeReport = (overrides: Partial<StudentReport['run']> = {}, student: Partial<StudentReport['student']> = {}): StudentReport => ({
    schema: STUDENT_REPORT_SCHEMA,
    exportedAt: '2026-12-29T00:00:00.000Z',
    appVersion: '2.1.0',
    student: { name: '小明', classCode: 'A1', ...student },
    run: {
      day: 50,
      goalDay: 150,
      goalLabel: '目标',
      goalAchieved: true,
      endReason: 'victory',
      endReasonLabel: '达成目标',
      grade: 'A',
      gradeLabel: '优秀',
      headline: '达成目标',
      identityId: 'entrepreneur',
      identityName: '辞职创业者',
      difficultyId: 'easy',
      difficultyName: '轻松',
      regionId: 'SEA',
      regionName: '东南亚',
      netWorth: 15000,
      targetNetWorth: 12000,
      cash: 8000,
      shopLevel: 6,
      targetShopLevel: 6,
      reputation: 70,
      healthScore: 4.5,
      totalOrders: 30,
      completedOrders: 28,
      totalRevenue: 9000,
      negativeReviews: 1,
      totalReviews: 30,
      negativeReviewRate: 0.033,
      totalFines: 0,
      overdueCancelled: 0,
      codRejected: 0,
      pendingReceivable: 500,
      inventoryValue: 2000,
      keyChoices: '扩量 → 独立经营',
      attributions: [],
      ...overrides,
    },
  });

  it('拒绝非 JSON、错误版本与缺失核心字段的文件', () => {
    expect(parseStudentReportJson('not json').ok).toBe(false);
    expect(parseStudentReportJson(JSON.stringify({ schema: 'other' })).ok).toBe(false);
    expect(
      parseStudentReportJson(JSON.stringify({ schema: STUDENT_REPORT_SCHEMA, student: {}, run: {} })).ok,
    ).toBe(false);
  });

  it('容忍缺省昵称/班级码与未知字段，规范化数值', () => {
    const parsed = parseStudentReportJson(
      JSON.stringify({
        schema: STUDENT_REPORT_SCHEMA,
        extra: 'ignored',
        student: {},
        run: { endReason: 'victory', day: 20, netWorth: 100, unknown: true },
      }),
    );
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.report.student.name).toBe('匿名学生');
      expect(parsed.report.run.day).toBe(20);
      expect(parsed.report.run.endReasonLabel).toBe('达成目标');
    }
  });

  it('汇总通关率、平均净资产与共性问题', () => {
    const passed = makeReport();
    const failed = makeReport(
      {
        goalAchieved: false,
        endReason: 'bankrupt',
        endReasonLabel: '资金链断裂',
        grade: 'F',
        day: 20,
        netWorth: 500,
        attributions: [
          { id: 'cash_runway', severity: 'critical', symptom: '现金撑不到回款', direct: 'a', root: 'b', evidence: 'c' },
          { id: 'cash_runway', severity: 'critical', symptom: '现金撑不到回款', direct: 'a', root: 'b', evidence: 'c' },
        ],
      },
      { name: '小红', classCode: 'A1' },
    );
    const agg = aggregateReports([passed, failed]);
    expect(agg.count).toBe(2);
    expect(agg.passedCount).toBe(1);
    expect(agg.passRate).toBe(0.5);
    expect(agg.avgNetWorth).toBe(7750);
    expect(agg.gradeCounts).toEqual({ A: 1, F: 1 });
    expect(agg.commonIssues).toEqual([{ id: 'cash_runway', symptom: '现金撑不到回款', count: 1 }]);
  });

  it('导出 CSV 带 BOM、表头与转义', () => {
    const report = makeReport(
      { keyChoices: '扩量, "稳健" → 独立\n经营' },
      { name: '小明, "A"', classCode: 'A1' },
    );
    const csv = buildClassCsv([report]);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain('班级码,学生,结果,是否通关');
    expect(csv).toContain('"小明, ""A"""');
    expect(csv).toContain('"扩量, ""稳健"" → 独立\n经营"');
  });
});
