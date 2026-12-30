// ============================================================
// 从一局 GameState 生成学生成绩单（JSON，给教师本地汇总）
// ------------------------------------------------------------
// 只导出经营结果与归因，不包含账号、设备或存档全文；
// 昵称/班级码可选，默认“匿名学生”，避免收集真实身份信息。
// ============================================================
import type { GameState } from '../types';
import { IDENTITIES } from '../data/identities';
import { REGIONS } from '../data/regions';
import { summarizeKeyChoices } from '../data/storyChoiceLabels';
import { buildEndReport, deriveEndMetrics } from './EndReport';
import {
  STUDENT_REPORT_SCHEMA,
  TOKSHOP_APP_VERSION,
  type StudentReport,
  type StudentReportEndReason,
} from '../../shared/studentReport';

export interface StudentReportOptions {
  studentName?: string;
  classCode?: string;
}

const DIFFICULTY_NAMES: Record<string, string> = {
  easy: '轻松',
  normal: '标准',
  hard: '硬核',
};

function cleanLabel(value: string | undefined, fallback: string, max = 40): string {
  const text = (value ?? '').trim().slice(0, max);
  return text || fallback;
}

export function buildStudentReport(
  state: GameState,
  options: StudentReportOptions = {},
  now = new Date(),
): StudentReport {
  const reason = state.endReason ?? 'preview';
  const report = buildEndReport(state, reason);
  const metrics = deriveEndMetrics(state);
  const identityId = state.identityId ?? 'entrepreneur';
  const identityName = IDENTITIES[identityId]?.name ?? identityId;
  const difficultyId = state.difficultyId ?? 'normal';
  const regionId = state.player.currentRegion;
  const regionName = REGIONS[regionId]?.nameCN ?? regionId;
  const endReason: StudentReportEndReason =
    reason === 'preview' ? 'in_progress' : reason;

  return {
    schema: STUDENT_REPORT_SCHEMA,
    exportedAt: now.toISOString(),
    appVersion: TOKSHOP_APP_VERSION,
    student: {
      name: cleanLabel(options.studentName, '匿名学生'),
      classCode: cleanLabel(options.classCode, '', 40),
    },
    run: {
      day: metrics.day,
      goalDay: metrics.goalDay,
      goalLabel: state.goal?.label ?? '',
      goalAchieved: reason === 'victory',
      endReason,
      endReasonLabel:
        endReason === 'victory'
          ? '达成目标'
          : endReason === 'bankrupt'
            ? '资金链断裂'
            : endReason === 'healthZero'
              ? '健康分归零关店'
              : endReason === 'deadline'
                ? '到期未达标'
                : '进行中',
      ...(report.grade ? { grade: report.grade } : {}),
      ...(report.gradeLabel ? { gradeLabel: report.gradeLabel } : {}),
      headline: report.headline,
      identityId,
      identityName,
      difficultyId,
      difficultyName: DIFFICULTY_NAMES[difficultyId] ?? difficultyId,
      regionId,
      regionName,
      netWorth: metrics.netWorth,
      targetNetWorth: metrics.targetNetWorth,
      cash: metrics.gold,
      shopLevel: metrics.shopLevel,
      targetShopLevel: metrics.targetShopLevel,
      reputation: state.player.reputation,
      healthScore: metrics.healthScore,
      totalOrders: metrics.totalOrders,
      completedOrders: Math.max(0, metrics.totalOrders - metrics.refundedOrCancelled),
      totalRevenue: state.player.totalRevenue,
      negativeReviews: metrics.negativeReviews,
      totalReviews: metrics.totalReviews,
      negativeReviewRate: metrics.negativeReviewRate,
      totalFines: metrics.totalFines,
      overdueCancelled: metrics.overdueCancelled,
      codRejected: metrics.codRejected,
      pendingReceivable: metrics.pendingReceivable,
      inventoryValue: metrics.inventoryValue,
      keyChoices: summarizeKeyChoices(state.storyLog ?? []) ?? '',
      attributions: report.attributions.map((a) => ({
        id: a.id,
        severity: a.severity,
        symptom: a.symptom,
        direct: a.direct,
        root: a.root,
        evidence: a.evidence,
      })),
    },
  };
}
