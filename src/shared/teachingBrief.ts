// ============================================================
// 课堂讲评提纲：从学生成绩单现算，不依赖网络与游戏引擎
// ------------------------------------------------------------
// 输入为教师页导入的 StudentReport[]，输出三段式提纲：
// 数据概览 → 最集中的问题（提问 + 课堂练习）→ 下一步安排。
// 只做统计与映射，不包含学生姓名，不编造数字。
// ============================================================
import {
  aggregateReports,
  type StudentReport,
  type StudentReportAttribution,
} from './studentReport';

export interface TeachingPlaybookItem {
  boardPrompt: string;
  classAction: string;
}

/** 问题 id → 课堂提问与可执行的课堂练习（对应 EndReport 的归因规则） */
export const TEACHING_PLAYBOOK: Record<string, TeachingPlaybookItem> = {
  health_zero_closed: {
    boardPrompt: '哪些行为会扣健康分？扣到 0 以后还有整改机会吗？',
    classAction: '一起列出 3 个最伤健康分的动作，并为每个动作写一个替代做法（当天发货 / 先看失败后果再选事件选项）。',
  },
  bankrupt_cashflow: {
    boardPrompt: '账上还有库存，为什么却发不出工资？请画出「现金 → 采购 → 库存 → 回款」的时间线。',
    classAction: '打开「每日经营小票」看失败前 7 天：找出最大一笔支出，算出至少需要留多少天固定成本的现金缓冲。',
  },
  // 兼容早期导出的成绩单（v1 时代问题 id）
  cash_runway: {
    boardPrompt: '账上还有库存，为什么却发不出工资？请画出「现金 → 采购 → 库存 → 回款」的时间线。',
    classAction: '打开「每日经营小票」看失败前 7 天：找出最大一笔支出，算出至少需要留多少天固定成本的现金缓冲。',
  },
  deadline_target: {
    boardPrompt: '到期没达标，是单量不够还是毛利太薄？怎么用最近 7 天的流水区分？',
    classAction: '看归因报告里的「近期日均经营利润」：先修一个亏损 SKU，或写出每天至少卖多少单才能覆盖固定成本。',
  },
  overdue_cancel: {
    boardPrompt: '订单来了，货为什么接不住？在途货算进「可售量」了吗？',
    classAction: '挑一个断货 SKU，按到货天数倒推安全库存，并把补货日写进日历。',
  },
  high_fines: {
    boardPrompt: '这笔罚款能不能在点「上架」之前就避免？',
    classAction: '用流程地图回看上架前检查：找出一个违规词或错放类目，写进自己的上架检查清单。',
  },
  bad_reviews: {
    boardPrompt: '差评是产品质量问题还是描述不符？跨境退货的成本由谁承担？',
    classAction: '抽查 3 条差评，重写一条商品描述，让买家预期与实物一致。',
  },
  tax_risk: {
    boardPrompt: '税号为什么不能等有订单再办？申报日应该怎么固定？',
    classAction: '把 VAT / 税号办理周期和每月申报日写进开店日历，并按期做一次申报演练。',
  },
  below_breakeven: {
    boardPrompt: '这个售价下，每卖一件到底赚还是亏？佣金、运费、退款摊销都算进去了吗？',
    classAction: '用「算账」面板重算一个 SKU 的保本价，然后决定：提价、换货还是停卖。',
  },
  below_real_margin: {
    boardPrompt: '为什么游戏里没亏，现实经营却还要多留利润缓冲？',
    classAction: '把一个 SKU 的头程、支付通道费和退货损失补进成本表，比较结算保本价与现实保本价。',
  },
  dead_stock: {
    boardPrompt: '仓库里那批货占了多少现金？按现在的动销速度还能卖多久？',
    classAction: '用动销天数而不是「单价便宜」决定下一次补货量；给积压品写一个促销清仓方案。',
  },
  preview_target: {
    boardPrompt: '如果你今天结束经营，距离目标还差多少？接下来靠什么追上？',
    classAction: '看板上的目标进度和回款日历，写出未来 7 天最重要的一个动作。',
  },
};

export interface TeachingTopic {
  id: string;
  symptom: string;
  count: number;
  share: number;
  severity: 'critical' | 'warning';
  sampleRoot: string;
  boardPrompt: string;
  classAction: string;
}

export interface TeachingBrief {
  totalReports: number;
  passedCount: number;
  passRate: number;
  overview: string;
  topics: TeachingTopic[];
  closing: string;
  /** 可直接复制/打印的纯文本提纲 */
  text: string;
}

interface IssueAccumulator {
  id: string;
  symptom: string;
  count: number;
  severity: 'critical' | 'warning';
  sampleRoot: string;
}

function pickHigherSeverity(
  a: 'critical' | 'warning',
  b: 'critical' | 'warning',
): 'critical' | 'warning' {
  return a === 'critical' || b === 'critical' ? 'critical' : 'warning';
}

function fallbackPlaybook(attr: StudentReportAttribution): TeachingPlaybookItem {
  return {
    boardPrompt: attr.root
      ? `这个结果背后的根因是什么？${attr.root}`
      : '这份成绩单里最值得复盘的一个决定是什么？',
    classAction: attr.direct
      ? '打开归因报告，用数据证据核对这个结论，再写出下一局要改的一个动作。'
      : '打开归因报告，选一个最重要的问题，写一条可验证的改进动作。',
  };
}

export function buildTeachingBrief(reports: StudentReport[]): TeachingBrief {
  const aggregate = aggregateReports(reports);
  const totalReports = reports.length;
  const passedCount = aggregate.passedCount;
  const passRate = aggregate.passRate;

  const issueMap = new Map<string, IssueAccumulator>();
  for (const report of reports) {
    const seen = new Set<string>();
    for (const attr of report.run.attributions) {
      const id = attr.id || attr.symptom;
      if (!id || seen.has(id)) continue;
      seen.add(id);
      const existing = issueMap.get(id);
      if (existing) {
        existing.count += 1;
        existing.severity = pickHigherSeverity(existing.severity, attr.severity);
        if (!existing.sampleRoot && attr.root) existing.sampleRoot = attr.root;
      } else {
        issueMap.set(id, {
          id,
          symptom: attr.symptom,
          count: 1,
          severity: attr.severity,
          sampleRoot: attr.root,
        });
      }
    }
  }

  const topics: TeachingTopic[] = [...issueMap.values()]
    .sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      if (a.severity !== b.severity) return a.severity === 'critical' ? -1 : 1;
      return a.id.localeCompare(b.id);
    })
    .slice(0, 3)
    .map((issue) => {
      const playbook = TEACHING_PLAYBOOK[issue.id] ?? fallbackPlaybook({
        id: issue.id,
        symptom: issue.symptom,
        severity: issue.severity,
        direct: '',
        root: issue.sampleRoot,
        evidence: '',
      });
      return {
        id: issue.id,
        symptom: issue.symptom,
        count: issue.count,
        share: totalReports > 0 ? issue.count / totalReports : 0,
        severity: issue.severity,
        sampleRoot: issue.sampleRoot,
        boardPrompt: playbook.boardPrompt,
        classAction: playbook.classAction,
      };
    });

  const overview = totalReports === 0
    ? '还没有导入成绩单。'
    : `共 ${totalReports} 份成绩单，${passedCount} 人达成目标（通关率 ${Math.round(passRate * 100)}%），平均净资产 $${Math.round(aggregate.avgNetWorth).toLocaleString()}，平均经营 ${aggregate.avgDay.toFixed(1)} 天。${
      topics[0]
        ? `最集中的问题是「${topics[0].symptom}」（${topics[0].count}/${totalReports} 人触发）。`
        : '没有学生触发归因问题规则，建议把课堂重点放在优秀案例分享与下一条主线。'
    }`;

  const closing = totalReports === 0
    ? ''
    : topics.length > 0 && passRate < 0.6
      ? '建议先集体讲评最集中的 1–2 个问题，再让学生用同一配置重开一局，只改一个变量，对比结果。'
      : passRate >= 0.6
        ? '班级整体已跑通主线。可以布置分层任务：通关的学生用重玩词条挑战 S 级或更早通关，未通关的学生先按归因报告改一个最大问题。'
        : '建议按问题分组讲评，每组只认领一个归因问题，下一局用同一配置验证改进。';

  const lines: string[] = [];
  lines.push('TokShop 课堂讲评提纲');
  lines.push('================================');
  lines.push(`导入成绩单：${totalReports} 份`);
  lines.push(`数据概览：${overview}`);
  if (topics.length > 0) {
    lines.push('');
    lines.push('一、重点讲评问题');
    topics.forEach((topic, index) => {
      lines.push(`${index + 1}. ${topic.symptom}（${topic.count} 人 / ${Math.round(topic.share * 100)}%${topic.severity === 'critical' ? ' · 关键' : ''}）`);
      if (topic.sampleRoot) lines.push(`   根因：${topic.sampleRoot}`);
      lines.push(`   课堂提问：${topic.boardPrompt}`);
      lines.push(`   课堂练习：${topic.classAction}`);
    });
  }
  lines.push('');
  lines.push('二、下一步安排');
  lines.push(closing || '暂无建议。');
  lines.push('');
  lines.push('（本提纲由教师本地页离线生成，仅基于导入的成绩单，不含学生姓名与个人信息。）');

  return {
    totalReports,
    passedCount,
    passRate,
    overview,
    topics,
    closing,
    text: lines.join('\n'),
  };
}
