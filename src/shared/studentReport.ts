// ============================================================
// 学员成绩单：导出格式、解析校验、班级汇总与 CSV
// ------------------------------------------------------------
// 纯函数、无游戏引擎依赖，游戏端（学生导出）和教师页（本地汇总）共用。
// 不包含账号、手机号、设备标识等个人信息；昵称与班级码由学生自愿填写。
// ============================================================

export const STUDENT_REPORT_SCHEMA = 'tokshop.student-report.v1' as const;
export const TOKSHOP_APP_VERSION = '2.1.0';

export type StudentReportEndReason = 'victory' | 'bankrupt' | 'healthZero' | 'deadline' | 'in_progress';

export interface StudentReportAttribution {
  id: string;
  severity: 'critical' | 'warning';
  symptom: string;
  direct: string;
  root: string;
  evidence: string;
}

export interface StudentReport {
  schema: typeof STUDENT_REPORT_SCHEMA;
  exportedAt: string;
  appVersion: string;
  student: {
    name: string;
    classCode: string;
  };
  run: {
    day: number;
    goalDay: number;
    goalLabel: string;
    goalAchieved: boolean;
    endReason: StudentReportEndReason;
    endReasonLabel: string;
    grade?: string;
    gradeLabel?: string;
    headline: string;
    identityId: string;
    identityName: string;
    difficultyId: string;
    difficultyName: string;
    regionId: string;
    regionName: string;
    netWorth: number;
    targetNetWorth: number;
    cash: number;
    shopLevel: number;
    targetShopLevel: number;
    reputation: number;
    healthScore: number;
    totalOrders: number;
    completedOrders: number;
    totalRevenue: number;
    negativeReviews: number;
    totalReviews: number;
    negativeReviewRate: number;
    totalFines: number;
    overdueCancelled: number;
    codRejected: number;
    pendingReceivable: number;
    inventoryValue: number;
    keyChoices: string;
    attributions: StudentReportAttribution[];
  };
}

export type ParseStudentReportResult =
  | { ok: true; report: StudentReport }
  | { ok: false; error: string };

export const END_REASON_OPTIONS: StudentReportEndReason[] = [
  'victory',
  'bankrupt',
  'healthZero',
  'deadline',
  'in_progress',
];

export const END_REASON_LABELS: Record<StudentReportEndReason, string> = {
  victory: '达成目标',
  bankrupt: '资金链断裂',
  healthZero: '健康分归零关店',
  deadline: '到期未达标',
  in_progress: '进行中',
};

export const GRADE_OPTIONS = ['S', 'A', 'B', 'C', 'D', 'F'] as const;
const ALLOWED_GRADES = new Set<string>(GRADE_OPTIONS);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function str(value: unknown, max = 300): string {
  if (typeof value !== 'string') return '';
  const withoutControls = Array.from(value)
    .filter((ch) => {
      const code = ch.charCodeAt(0);
      return code === 9 || code === 10 || code === 13 || code >= 32;
    })
    .join('');
  return withoutControls.trim().slice(0, max);
}

function num(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

function bool(value: unknown): boolean {
  return value === true;
}

function parseAttributions(value: unknown): StudentReportAttribution[] {
  if (!Array.isArray(value)) return [];
  const result: StudentReportAttribution[] = [];
  for (const raw of value.slice(0, 12)) {
    if (!isRecord(raw)) continue;
    const symptom = str(raw.symptom, 300);
    if (!symptom) continue;
    result.push({
      id: str(raw.id, 80) || `issue-${result.length + 1}`,
      severity: raw.severity === 'critical' ? 'critical' : 'warning',
      symptom,
      direct: str(raw.direct, 500),
      root: str(raw.root, 500),
      evidence: str(raw.evidence, 500),
    });
  }
  return result;
}

/**
 * 校验并规范化一份成绩单 JSON。
 * 对未知字段宽容、对核心字段严格；全部字段做长度/数值边界处理。
 */
export function parseStudentReportJson(text: string): ParseStudentReportResult {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, error: '不是有效的 JSON 文件' };
  }
  if (!isRecord(raw)) return { ok: false, error: '文件内容不是 JSON 对象' };
  if (raw.schema !== STUDENT_REPORT_SCHEMA) {
    return { ok: false, error: '报告版本不匹配（需要 tokshop.student-report.v1）' };
  }
  if (!isRecord(raw.student) || !isRecord(raw.run)) {
    return { ok: false, error: '报告缺少 student 或 run 字段' };
  }
  const runRaw = raw.run;
  const endReasonRaw = str(runRaw.endReason, 40);
  if (!END_REASON_OPTIONS.includes(endReasonRaw as StudentReportEndReason)) {
    return { ok: false, error: '报告缺少有效的 endReason' };
  }
  const endReason = endReasonRaw as StudentReportEndReason;
  const gradeRaw = str(runRaw.grade, 2);
  const grade = ALLOWED_GRADES.has(gradeRaw) ? gradeRaw : undefined;
  const studentName = str(raw.student.name, 40) || '匿名学生';
  const classCode = str(raw.student.classCode, 40);

  const report: StudentReport = {
    schema: STUDENT_REPORT_SCHEMA,
    exportedAt: str(raw.exportedAt, 40) || new Date(0).toISOString(),
    appVersion: str(raw.appVersion, 20) || 'unknown',
    student: { name: studentName, classCode },
    run: {
      day: num(runRaw.day),
      goalDay: num(runRaw.goalDay),
      goalLabel: str(runRaw.goalLabel, 200),
      goalAchieved: bool(runRaw.goalAchieved),
      endReason,
      endReasonLabel: str(runRaw.endReasonLabel, 60) || END_REASON_LABELS[endReason],
      ...(grade ? { grade } : {}),
      ...(grade ? { gradeLabel: str(runRaw.gradeLabel, 80) } : {}),
      headline: str(runRaw.headline, 300),
      identityId: str(runRaw.identityId, 40),
      identityName: str(runRaw.identityName, 60),
      difficultyId: str(runRaw.difficultyId, 20),
      difficultyName: str(runRaw.difficultyName, 30) || str(runRaw.difficultyId, 20),
      regionId: str(runRaw.regionId, 20),
      regionName: str(runRaw.regionName, 60),
      netWorth: num(runRaw.netWorth),
      targetNetWorth: num(runRaw.targetNetWorth),
      cash: num(runRaw.cash),
      shopLevel: num(runRaw.shopLevel),
      targetShopLevel: num(runRaw.targetShopLevel),
      reputation: num(runRaw.reputation),
      healthScore: num(runRaw.healthScore),
      totalOrders: num(runRaw.totalOrders),
      completedOrders: num(runRaw.completedOrders),
      totalRevenue: num(runRaw.totalRevenue),
      negativeReviews: num(runRaw.negativeReviews),
      totalReviews: num(runRaw.totalReviews),
      negativeReviewRate: num(runRaw.negativeReviewRate),
      totalFines: num(runRaw.totalFines),
      overdueCancelled: num(runRaw.overdueCancelled),
      codRejected: num(runRaw.codRejected),
      pendingReceivable: num(runRaw.pendingReceivable),
      inventoryValue: num(runRaw.inventoryValue),
      keyChoices: str(runRaw.keyChoices, 200),
      attributions: parseAttributions(runRaw.attributions),
    },
  };
  return { ok: true, report };
}

export interface CommonIssue {
  id: string;
  symptom: string;
  count: number;
}

export interface ClassAggregate {
  count: number;
  passedCount: number;
  passRate: number;
  avgNetWorth: number;
  avgDay: number;
  gradeCounts: Record<string, number>;
  commonIssues: CommonIssue[];
}

export function aggregateReports(reports: StudentReport[]): ClassAggregate {
  const count = reports.length;
  const passedCount = reports.filter((r) => r.run.goalAchieved).length;
  const avgNetWorth = count > 0 ? reports.reduce((sum, r) => sum + r.run.netWorth, 0) / count : 0;
  const avgDay = count > 0 ? reports.reduce((sum, r) => sum + r.run.day, 0) / count : 0;
  const gradeCounts: Record<string, number> = {};
  const issueMap = new Map<string, CommonIssue>();

  for (const report of reports) {
    const grade = report.run.grade;
    if (grade) gradeCounts[grade] = (gradeCounts[grade] ?? 0) + 1;
    const seen = new Set<string>();
    for (const attr of report.run.attributions) {
      const key = attr.id || attr.symptom;
      if (seen.has(key)) continue;
      seen.add(key);
      const existing = issueMap.get(key);
      if (existing) existing.count += 1;
      else issueMap.set(key, { id: key, symptom: attr.symptom, count: 1 });
    }
  }

  return {
    count,
    passedCount,
    passRate: count > 0 ? passedCount / count : 0,
    avgNetWorth,
    avgDay,
    gradeCounts,
    commonIssues: [...issueMap.values()].sort((a, b) => b.count - a.count).slice(0, 5),
  };
}

export function reportPrimaryIssue(report: StudentReport): StudentReportAttribution | null {
  if (report.run.attributions.length === 0) return null;
  return (
    report.run.attributions.find((a) => a.severity === 'critical') ??
    report.run.attributions[0]
  );
}

const CSV_HEADERS = [
  '班级码',
  '学生',
  '结果',
  '是否通关',
  '评级',
  '评价',
  '经营天数',
  '目标天数',
  '净资产',
  '目标净资产',
  '现金',
  '店铺等级',
  '身份',
  '难度',
  '区域',
  '订单数',
  '完成订单',
  '累计营收',
  '差评数',
  '差评率',
  '罚款',
  '超时取消',
  'COD拒收',
  '待回款',
  '主要问题',
  '关键抉择',
  '导出时间',
];

function csvCell(value: string | number): string {
  const text = String(value);
  // 用 split/join 而不是 /"/g：某些子路径反代会对 JS 做 `"/` 文本替换，
  // 正则字面量会被改写成非法 flags，直接让整个模块解析失败（线上黑屏根因）。
  if (/[",\r\n]/.test(text)) return `"${text.split('"').join('""')}"`;
  return text;
}

/** 生成带 BOM 的 CSV，Excel 直接打开不乱码 */
export function buildClassCsv(reports: StudentReport[]): string {
  const lines: string[] = [CSV_HEADERS.map(csvCell).join(',')];
  for (const report of reports) {
    const r = report.run;
    const issue = reportPrimaryIssue(report);
    lines.push(
      [
        report.student.classCode || '未填写班级',
        report.student.name,
        r.endReasonLabel,
        r.goalAchieved ? '是' : '否',
        r.grade ?? '',
        r.gradeLabel ?? '',
        r.day,
        r.goalDay,
        r.netWorth.toFixed(2),
        r.targetNetWorth,
        r.cash.toFixed(2),
        r.shopLevel,
        r.identityName,
        r.difficultyName,
        r.regionName,
        r.totalOrders,
        r.completedOrders,
        r.totalRevenue.toFixed(2),
        r.negativeReviews,
        `${(r.negativeReviewRate * 100).toFixed(1)}%`,
        r.totalFines.toFixed(2),
        r.overdueCancelled,
        r.codRejected,
        r.pendingReceivable.toFixed(2),
        issue ? issue.symptom : '',
        r.keyChoices,
        report.exportedAt,
      ]
        .map(csvCell)
        .join(','),
    );
  }
  return `\uFEFF${lines.join('\r\n')}`;
}
