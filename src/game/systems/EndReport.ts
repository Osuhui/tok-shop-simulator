// ============================================================
// 失败归因报告（P0-3）
// ------------------------------------------------------------
// 目标（Improvement_Plan_v2 附录 C + §P0-3）：
//   "每条归因都能从 cashLedger / inventory / orders 数据反推，不允许写死文案。"
//
// 因此这里没有任何"如果第 N 局就显示 X"的写法，只有两种东西：
//   1. 由 state 派生的指标（现金、待回款、超时取消单数、差评率、罚款、稽查风险…）
//   2. 只有当指标越过阈值时才成立的规则（when），并且必须自带数字证据（evidence）
//
// 三层结构：现象（symptom）→ 直接原因（direct）→ 根本原因（root）→ 2 条建议
// 如果一条规则都没触发，报告会明说"没有发现问题"，而不是硬编一段文案。
// ============================================================
import type { GameState, InventoryItem, Product } from '../types';
import { getProduct } from '../data/products';
import { getRegionConfig } from '../data/regions';
import { round2 } from '../engine/cash';
import { computeInventoryValue, computeNetWorth } from '../engine/valuation';
import { BANKRUPTCY_THRESHOLD, calculateDailyFixedCost } from '../engine/formulas';
import { getActiveRuleMults } from '../engine/StoryDirector';
import { computeUnitEconomics } from './UnitEconomics';
import { shippingMultiplier } from './CarriersSystem';
import { summarizeLedger } from '../engine/cash';
import { summarizeReceivables } from './Receivables';
import { summarizeKeyChoices } from '../data/storyChoiceLabels';
import { buildEndingEpilogue, type EndingEpilogue } from '../data/endings';

export type EndReason = 'bankrupt' | 'healthZero' | 'deadline' | 'victory' | 'preview';

export interface Attribution {
  id: string;
  /** 现象：玩家看得见的结果 */
  symptom: string;
  /** 直接原因：数据直接指向的那一项 */
  direct: string;
  /** 根本原因：跨境经营上的认知缺口 */
  root: string;
  /** 下次建议（恰好 2 条） */
  suggestions: [string, string];
  /** 数字证据（由 state 现算，不允许写死） */
  evidence: string;
  severity: 'critical' | 'warning';
}

export interface EndReportMetric {
  label: string;
  value: string;
  tone?: 'good' | 'bad' | 'neutral';
}

export type EndReportGrade = 'S' | 'A' | 'B' | 'C' | 'D' | 'F';

export interface EndReport {
  reason: EndReason;
  grade?: EndReportGrade;
  gradeLabel?: string;
  /** 一句话结论 */
  headline: string;
  /** 关键指标（数据来自 state） */
  summary: EndReportMetric[];
  attributions: Attribution[];
  /** 一条规则都没触发 */
  noIssueFound: boolean;
  /** 身份 × 区域章节的专属结局（中途预览不给） */
  epilogue?: EndingEpilogue;
}

/** 归因所需的派生指标 */
export interface EndReportMetrics {
  day: number;
  goalDay: number;
  gold: number;
  netWorth: number;
  targetNetWorth: number;
  inventoryValue: number;
  inventoryCost: number;
  inventoryUnits: number;
  /** 已发货但还没回款的订单应收 */
  pendingReceivable: number;
  /** 已发货未回款的订单数 */
  pendingReceivableOrders: number;
  /** 非 COD 的取消单（超时未发货） */
  overdueCancelled: number;
  /** COD 拒收单 */
  codRejected: number;
  totalOrders: number;
  refundedOrCancelled: number;
  negativeReviews: number;
  totalReviews: number;
  negativeReviewRate: number;
  totalFines: number;
  auditRisk: number;
  latePenalty: number;
  /** 平台健康分（0–5，归零会被平台关店） */
  healthScore: number;
  /** 近期日均经营利润；优先用流水并剔除采购/升级/办证等一次性支出。 */
  recentDailyProfit: number;
  recentProfitDays: number;
  shopLevel: number;
  targetShopLevel: number;
  /** 按结算口径确实亏损的在售 SKU。 */
  belowBreakEvenSkus: Array<{
    product: Product;
    item: InventoryItem;
    price: number;
    breakEven: number;
    realBreakEven: number;
    settledUnitProfit: number;
  }>;
  /** 仅低于含 ≈ 项的现实保本价、但游戏结算仍不亏的 SKU。 */
  belowRealBreakEvenSkus: EndReportMetrics['belowBreakEvenSkus'];
  dailyFixedCost: number;
}

/** 从 state 派生全部指标（纯函数，测试直接用） */
export function deriveEndMetrics(state: GameState): EndReportMetrics {
  const region = getRegionConfig(state.player.currentRegion);
  const totalReviews = state.reviews.length;
  const negativeReviews = state.reviews.filter((r) => r.sentiment === 'negative').length;

  const receivables = summarizeReceivables(state);
  const overdueCancelled = state.orders.filter(
    (o) => o.status === 'cancelled' && !o.isCOD,
  ).length;
  const codRejected = state.orders.filter((o) => o.status === 'cancelled' && o.isCOD).length;

  const ledgerDays = [...new Set(
    (state.cashLedger ?? [])
      .filter((entry) => entry.day <= state.player.day && entry.day >= state.player.day - 6)
      .map((entry) => entry.day),
  )];
  let recentDailyProfit = 0;
  let recentProfitDays = 0;
  if (ledgerDays.length > 0) {
    const operatingProfit = ledgerDays.reduce((sum, day) => {
      const summary = summarizeLedger((state.cashLedger ?? []).filter((entry) => entry.day === day));
      const oneOffInvestment =
        (summary.expenses.sourcing ?? 0) +
        (summary.expenses.upgrade ?? 0) +
        (summary.expenses.certificate ?? 0);
      return sum + summary.netProfit + oneOffInvestment;
    }, 0);
    recentProfitDays = ledgerDays.length;
    recentDailyProfit = round2(operatingProfit / recentProfitDays);
  } else {
    const revenueHistory = state.metricsHistory?.revenue ?? [];
    const expenseHistory = state.metricsHistory?.expense ?? [];
    recentProfitDays = Math.min(7, revenueHistory.length);
    const recentRevenue = revenueHistory.slice(-recentProfitDays).reduce((a, b) => a + b, 0);
    const recentExpense = expenseHistory.slice(-recentProfitDays).reduce((a, b) => a + b, 0);
    recentDailyProfit = recentProfitDays > 0 ? round2((recentRevenue - recentExpense) / recentProfitDays) : 0;
  }

  const belowBreakEvenSkus: EndReportMetrics['belowBreakEvenSkus'] = [];
  const belowRealBreakEvenSkus: EndReportMetrics['belowRealBreakEvenSkus'] = [];
  const customerServiceCount = state.employees.filter((employee) => employee.role === 'cs').length;
  const carrierMultiplier = shippingMultiplier({ carrierId: state.carrierId }, state.player.day);
  for (const item of state.inventory) {
    const sellingPrice = item.sellingPrice ?? 0;
    if (item.quantity <= 0 || !(item.isListed ?? false) || sellingPrice <= 0) continue;
    const product = getProduct(item.productId);
    if (!product) continue;
    const economics = computeUnitEconomics({
      product,
      region,
      sellingPrice,
      unitCost: item.unitCost,
      customerServiceCount,
      shippingMultiplier: carrierMultiplier,
    });
    const entry = {
      product,
      item,
      price: sellingPrice,
      breakEven: economics.breakEvenPrice,
      realBreakEven: economics.realBreakEvenPrice,
      settledUnitProfit: economics.settledGrossProfit,
    };
    if (economics.settledGrossProfit < 0) belowBreakEvenSkus.push(entry);
    else if (sellingPrice < economics.realBreakEvenPrice) belowRealBreakEvenSkus.push(entry);
  }

  const dailyFixedCost = calculateDailyFixedCost(
    state,
    getActiveRuleMults(state).costMult.operating,
  );

  return {
    day: state.player.day,
    goalDay: state.goal?.day ?? 0,
    gold: state.player.gold,
    netWorth: computeNetWorth(state),
    targetNetWorth: state.goal?.netWorth ?? 0,
    inventoryValue: computeInventoryValue(state.inventory),
    inventoryCost: round2(
      state.inventory.reduce(
        (sum, i) => sum + (i.unitCost ?? getProduct(i.productId)?.cost ?? 0) * i.quantity,
        0,
      ),
    ),
    inventoryUnits: state.inventory.reduce((sum, i) => sum + i.quantity, 0),
    pendingReceivable: receivables.totalAmount,
    pendingReceivableOrders: receivables.count,
    overdueCancelled,
    codRejected,
    totalOrders: state.orders.length,
    refundedOrCancelled: state.orders.filter((o) => o.status === 'cancelled' || o.status === 'refunded')
      .length,
    negativeReviews,
    totalReviews,
    negativeReviewRate: totalReviews > 0 ? negativeReviews / totalReviews : 0,
    totalFines: state.player.totalFines,
    healthScore: state.player.healthScore,
    auditRisk: state.tax.auditRisk,
    latePenalty: state.tax.latePenalty ?? 0,
    recentDailyProfit,
    recentProfitDays,
    shopLevel: state.player.shopLevel,
    targetShopLevel: state.goal?.shopLevel ?? 0,
    belowBreakEvenSkus,
    belowRealBreakEvenSkus,
    dailyFixedCost,
  };
}

/** 规则：每条都必须由数据触发，并给出证据 */
interface AttributionRule {
  id: string;
  severity: Attribution['severity'];
  when: (m: EndReportMetrics, reason: EndReason) => boolean;
  build: (m: EndReportMetrics, reason: EndReason) => Omit<Attribution, 'id' | 'severity'>;
}

const RULES: AttributionRule[] = [
  // ⓪ 健康分归零：平台关店（新口径：归零直接关店）
  {
    id: 'health_zero_closed',
    severity: 'critical',
    when: (_m, reason) => reason === 'healthZero',
    build: (m) => ({
      symptom: `第 ${m.day} 天健康分归零，平台关闭了你的店铺。`,
      direct: `累计超时取消 ${m.overdueCancelled} 单、差评 ${m.negativeReviews} 条、罚款 $${m.totalFines.toFixed(0)}——这些都会持续扣健康分（贷款逾期同样会扣）。`,
      root: '健康分是平台的履约与口碑底线：扣到 0 就不再给整改机会，直接关店。',
      suggestions: [
        '待发货订单当天发掉，宁可少接单也别超时（超时 1 单扣 0.2）',
        '避开会一次性大幅扣健康分的高风险事件选项，先看失败后果再选',
      ],
      evidence: `健康分 ${m.healthScore.toFixed(1)} / 5 · 超时取消 ${m.overdueCancelled} 单 · 差评 ${m.negativeReviews} 条 · 罚款 $${m.totalFines.toFixed(0)}`,
    }),
  },
  // ① 破产：现金断裂 —— 先把"钱压在哪"讲清楚
  {
    id: 'bankrupt_cashflow',
    severity: 'critical',
    when: (m, reason) => reason === 'bankrupt' || m.gold <= BANKRUPTCY_THRESHOLD,
    build: (m) => ({
      symptom: `现金撑不住了（账上 $${m.gold.toFixed(0)}），店铺停摆。`,
      direct:
        m.pendingReceivable > 0
          ? `钱压在路上：$${m.pendingReceivable.toFixed(0)} 的货款还没回到你手上，而库存又压了 $${m.inventoryCost.toFixed(0)}。`
          : `钱压在库存里：仓里 ${m.inventoryUnits} 件货值 $${m.inventoryCost.toFixed(0)}，但没变成回款。`,
      root: '回款周期长于你的资金周转天数——跨境的钱要"先出后进"，你没有给账期留缓冲。',
      suggestions: [
        '把现金缓冲拉到 30 天固定成本以上再扩张（本局日固定成本约 $' + m.dailyFixedCost.toFixed(0) + '）',
        '缩短备货周期：少量多次补货，别一次把现金压成一仓死货',
      ],
      evidence: `现金 $${m.gold.toFixed(0)} · 待回款 $${m.pendingReceivable.toFixed(0)}（${m.pendingReceivableOrders} 单）· 库存成本 $${m.inventoryCost.toFixed(0)}`,
    }),
  },

  // ② 到期未达标：拆成"单量不足"或"毛利过低"两种可区分的根因
  {
    id: 'deadline_target',
    severity: 'critical',
    when: (m, reason) => reason === 'deadline' && m.netWorth < m.targetNetWorth,
    build: (m) => ({
      symptom: `第 ${m.day} 天到期，净资产 $${m.netWorth.toFixed(0)}，没够到目标 $${m.targetNetWorth.toFixed(0)}。`,
      direct:
        m.recentDailyProfit < 0
          ? `最近 ${m.recentProfitDays} 天日均经营亏损 $${Math.abs(m.recentDailyProfit).toFixed(0)}，越做越少。`
          : m.recentDailyProfit > 0
            ? `最近 ${m.recentProfitDays} 天日均经营利润 $${m.recentDailyProfit.toFixed(0)}，按这个速度追不上目标。`
            : '近期经营收支都几乎为 0——生意根本没跑起来，谈不上增长。',
      root:
        m.belowBreakEvenSkus.length > 0
          ? '毛利太薄：有商品卖价低于保本价，单量再多也填不平成本。'
          : '单量不足：流量没跑起来，固定成本摊不薄。',
      suggestions: [
        m.belowBreakEvenSkus.length > 0
          ? '先把低于保本价的 SKU 提价或换货（用「单位经济卡」看保本价）'
          : '增加曝光：达人带货 / 投流，比单纯等自然流量更快',
        '盯住「日盈亏平衡单量」：每天卖不到这个数就是在亏固定成本',
      ],
      evidence: `净资产 $${m.netWorth.toFixed(0)} / 目标 $${m.targetNetWorth.toFixed(0)} · 近 ${m.recentProfitDays} 天日均经营利润 $${m.recentDailyProfit.toFixed(0)}（不含采购/升级/办证） · 结算亏损 SKU ${m.belowBreakEvenSkus.length} 个`,
    }),
  },

  // ③ 中途预览：说明"如果今天结束"与正式到期的区别，不把未来目标写成已经到期
  {
    id: 'preview_target',
    severity: 'warning',
    when: (m, reason) => reason === 'preview' && m.targetNetWorth > 0 && m.netWorth < m.targetNetWorth,
    build: (m) => ({
      symptom: `如果今天结束：第 ${m.day} 天净资产 $${m.netWorth.toFixed(0)}，距离 Day ${m.goalDay} 的目标还差 $${(m.targetNetWorth - m.netWorth).toFixed(0)}。`,
      direct:
        m.recentDailyProfit < 0
          ? `最近 ${m.recentProfitDays} 天日均经营亏损 $${Math.abs(m.recentDailyProfit).toFixed(0)}，需要先止血。`
          : m.recentDailyProfit > 0
            ? `最近 ${m.recentProfitDays} 天日均经营利润 $${m.recentDailyProfit.toFixed(0)}，按当前速度继续推进。`
            : '近期经营收支都几乎为 0，经营还没有形成稳定循环。',
      root:
        m.belowBreakEvenSkus.length > 0
          ? '扩张前仍有低于保本价的商品，先修正毛利再追求单量。'
          : '目标进度由持续订单与回款积累，不是只看某一天的营收。',
      suggestions: [
        m.belowBreakEvenSkus.length > 0
          ? '先修正低于保本价的 SKU，避免越卖越亏'
          : '保持发货节奏，并在看板跟踪在途应收与预计到账日',
        m.recentDailyProfit < 0
          ? '优先减少固定成本与无效营销，让近期日均经营利润转正'
          : '用「单位经济卡」确认每单有正毛利，再扩大流量',
      ],
      evidence: `当前净资产 $${m.netWorth.toFixed(0)} / Day ${m.goalDay} 目标 $${m.targetNetWorth.toFixed(0)} · 还差 $${(m.targetNetWorth - m.netWorth).toFixed(0)} · 近 ${m.recentProfitDays} 天日均经营利润 $${m.recentDailyProfit.toFixed(0)}`,
    }),
  },

  // ④ 订单超时取消：库存与备货问题
  {
    id: 'overdue_cancel',
    severity: 'critical',
    when: (m) => m.overdueCancelled >= 3,
    build: (m) => ({
      symptom: `${m.overdueCancelled} 张订单因为超时未发货被取消。`,
      direct: '货不够或没及时发：订单来了，库存接不住，最后超时取消。',
      root: '备货不及时 / 在途货没算进可售量——跨境到货要时间，你按"现货"的节奏在接单。',
      suggestions: [
        '设安全库存：把「可售量 − 未发货订单」当真实库存看，别看到"在库"就以为能卖',
        '旺季提前 7 天补货，并把在途天数写进补货公式',
      ],
      evidence: `超时取消 ${m.overdueCancelled} 单（另有 COD 拒收 ${m.codRejected} 单）· 库存 ${m.inventoryUnits} 件`,
    }),
  },

  // ④ 罚款偏高：合规知识缺口
  {
    id: 'high_fines',
    severity: 'warning',
    when: (m) => m.totalFines >= 50,
    build: (m) => ({
      symptom: `累计被罚 $${m.totalFines.toFixed(0)}。`,
      direct: '踩了平台规则：违规词、类目错放或逾期发货都会直接罚款。',
      root: '合规知识缺口——上架前没做词表检查，也没看类目与时效要求。',
      suggestions: [
        '上架前查一遍违规词（品牌词、绝对化用语），把常踩的词记成黑名单',
        '把发货时效当成硬约束：超时不只是罚钱，还扣店铺分、影响后续流量',
      ],
      evidence: `累计罚款 $${m.totalFines.toFixed(0)} · 总订单 ${m.totalOrders} 单`,
    }),
  },

  // ⑤ 差评率高：选品与描述问题
  {
    id: 'bad_reviews',
    severity: 'warning',
    when: (m) => m.totalReviews >= 5 && m.negativeReviewRate >= 0.25,
    build: (m) => ({
      symptom: `差评率 ${(m.negativeReviewRate * 100).toFixed(0)}%（${m.negativeReviews}/${m.totalReviews}）。`,
      direct: '买家收到的货与描述不一致，或质量不稳定。',
      root: '选品与验货环节缺失——跨境退货成本极高，问题货卖出去就是纯亏。',
      suggestions: [
        '先打样验货再压大货，把"描述"写到与实物一致',
        '差评及时回复（客服面板），别让差评持续拉低转化',
      ],
      evidence: `差评 ${m.negativeReviews} / 评价 ${m.totalReviews} · 取消/退款订单 ${m.refundedOrCancelled} 单`,
    }),
  },

  // ⑥ 稽查风险：税务规划缺失
  {
    id: 'tax_risk',
    severity: 'warning',
    when: (m) => m.auditRisk >= 0.3 || m.latePenalty > 0,
    build: (m) => ({
      symptom: `稽查风险累积到 ${(m.auditRisk * 100).toFixed(0)}%，滞纳金 $${m.latePenalty.toFixed(0)}。`,
      direct: '到申报期没有申报缴税，欠税按周期累加滞纳金。',
      root: '税号与申报周期没提前规划——VAT 注册要几周，等你想起申报时已经逾期。',
      suggestions: [
        '先办 VAT/税号再放量，别等有单了才补',
        '把申报日固定成每月同一天，宁可按期零申报也别逾期',
      ],
      evidence: `稽查风险 ${(m.auditRisk * 100).toFixed(0)}% · 滞纳金 $${m.latePenalty.toFixed(0)}`,
    }),
  },

  // ⑦ 定价低于结算保本价：这才是游戏里确实会亏的部分
  {
    id: 'below_breakeven',
    severity: 'critical',
    when: (m) => m.belowBreakEvenSkus.length > 0,
    build: (m) => {
      const worst = m.belowBreakEvenSkus[0];
      return {
        symptom: `${m.belowBreakEvenSkus.length} 个在售商品按结算口径会亏损。`,
        direct: `${worst.product.name} 卖 $${worst.price.toFixed(2)}，结算保本价 $${worst.breakEven.toFixed(2)}，每卖一件约亏 $${Math.abs(worst.settledUnitProfit).toFixed(2)}。`,
        root: '成本认知缺失——只看采购价，没把佣金、运费、退款摊销和达人佣金算进去。',
        suggestions: [
          '定价前先看保本价（「算账」面板），别用采购价 × 2 拍脑袋',
          '实在要低价冲量，也要先确认"结算口径单件贡献 > 0"，否则冲得越多亏得越快',
        ],
        evidence: `共 ${m.belowBreakEvenSkus.length} 个 SKU 结算亏损，最差单件贡献 $${worst.settledUnitProfit.toFixed(2)}`,
      };
    },
  },

  {
    id: 'below_real_margin',
    severity: 'warning',
    when: (m) => m.belowRealBreakEvenSkus.length > 0,
    build: (m) => {
      const worst = m.belowRealBreakEvenSkus[0];
      return {
        symptom: `${m.belowRealBreakEvenSkus.length} 个在售商品低于现实全成本保本价，但游戏结算尚未亏损。`,
        direct: `${worst.product.name} 卖 $${worst.price.toFixed(2)}，现实保本价约 $${worst.realBreakEven.toFixed(2)}；缺口来自尚未进结算的头程与支付费估算。`,
        root: '游戏沙盘为了节奏简化了部分成本；若照搬到现实经营，需要额外留出利润缓冲。',
        suggestions: [
          '默认沙盘里以「结算保本价」判断是否亏损，以「现实保本价」判断抗风险能力',
          '准备进入真实经营时，把头程、支付通道费与退货损失补进预算',
        ],
        evidence: `现实保本价约 $${worst.realBreakEven.toFixed(2)} · 当前售价 $${worst.price.toFixed(2)} · 结算单件贡献 $${worst.settledUnitProfit.toFixed(2)}`,
      };
    },
  },

  // ⑧ 库存积压：周转慢
  {
    id: 'dead_stock',
    severity: 'warning',
    when: (m) => m.inventoryUnits >= 200 && m.recentDailyProfit <= 0,
    build: (m) => ({
      symptom: `仓里压了 ${m.inventoryUnits} 件货（成本 $${m.inventoryCost.toFixed(0)}），还在亏钱。`,
      direct: '货卖不动，现金全变成了库存。',
      root: '选品失误或季节错配——跨境库存不会自己变钱，只会贬值。',
      suggestions: [
        '促销清仓回笼现金（比压着更划算），再把钱换到动销的品上',
        '下次按"动销天数"下单，而不是按"单价便宜"下单',
      ],
      evidence: `库存 ${m.inventoryUnits} 件 · 库存成本 $${m.inventoryCost.toFixed(0)} · 近 ${m.recentProfitDays} 天日均经营利润 $${m.recentDailyProfit.toFixed(0)}`,
    }),
  },
];

/** 通关要求等级与净资产同时达标，因此用两者完成率的较低值评级。 */
function gradeEndReport(
  metrics: EndReportMetrics,
  reason: EndReason,
): { grade?: EndReportGrade; gradeLabel?: string } {
  if (reason === 'preview') return {};
  if (reason === 'bankrupt') return { grade: 'F', gradeLabel: '资金链断裂' };
  if (reason === 'healthZero') return { grade: 'F', gradeLabel: '健康分归零，平台关店' };

  const netWorthRatio = metrics.targetNetWorth > 0
    ? Math.max(0, metrics.netWorth) / metrics.targetNetWorth
    : 1;
  const levelRatio = metrics.targetShopLevel > 0
    ? metrics.shopLevel / metrics.targetShopLevel
    : 1;
  const completion = Math.min(netWorthRatio, levelRatio);
  const grade: EndReportGrade = completion >= 1.15
    ? 'S'
    : completion >= 1
      ? 'A'
      : completion >= 0.85
        ? 'B'
        : completion >= 0.6
          ? 'C'
          : completion >= 0.3
            ? 'D'
            : 'F';
  const gradeLabels: Record<EndReportGrade, string> = {
    S: '超额达成',
    A: '目标达成',
    B: '接近目标',
    C: '仍有差距',
    D: '差距较大',
    F: '经营失利',
  };
  return { grade, gradeLabel: gradeLabels[grade] };
}

/** 生成归因报告 */
export function buildEndReport(state: GameState, reason?: EndReason): EndReport {
  const resolvedReason: EndReason = reason ?? state.endReason ?? 'preview';
  const metrics = deriveEndMetrics(state);
  const rating = gradeEndReport(metrics, resolvedReason);

  const attributions: Attribution[] = RULES.filter((rule) => rule.when(metrics, resolvedReason))
    .sort((a, b) => (a.severity === b.severity ? 0 : a.severity === 'critical' ? -1 : 1))
    .map((rule) => ({ id: rule.id, severity: rule.severity, ...rule.build(metrics, resolvedReason) }));

  const headline =
    attributions.length > 0
      ? attributions[0].symptom
      : '这一局没有触发明显的经营问题规则——数据看起来是健康的。';
  const keyChoices = summarizeKeyChoices(state.storyLog ?? []);

  return {
    reason: resolvedReason,
    ...rating,
    headline,
    summary: [
      ...(rating.grade
        ? [{
            label: '终局评价',
            value: `${rating.grade} · ${rating.gradeLabel}`,
            tone: (rating.grade === 'S' || rating.grade === 'A' ? 'good' : rating.grade === 'F' ? 'bad' : 'neutral') as 'good' | 'bad' | 'neutral',
          }]
        : []),
      ...(keyChoices
        ? [{ label: '关键抉择', value: keyChoices, tone: 'neutral' as const }]
        : []),
      { label: '经营天数', value: `${metrics.day} 天`, tone: 'neutral' },
      {
        label: '净资产',
        value: `$${metrics.netWorth.toFixed(0)}`,
        tone: metrics.targetNetWorth > 0 && metrics.netWorth >= metrics.targetNetWorth ? 'good' : 'neutral',
      },
      {
        label: '店铺等级',
        value: metrics.targetShopLevel > 0
          ? `Lv.${metrics.shopLevel} / ${metrics.targetShopLevel}`
          : `Lv.${metrics.shopLevel}`,
        tone: metrics.targetShopLevel > 0 && metrics.shopLevel >= metrics.targetShopLevel ? 'good' : 'neutral',
      },
      {
        label: '近期日均经营利润',
        value: `${metrics.recentDailyProfit >= 0 ? '+' : '-'}$${Math.abs(metrics.recentDailyProfit).toFixed(0)}`,
        tone: metrics.recentDailyProfit >= 0 ? 'good' : 'bad',
      },
      { label: '累计罚款', value: `$${metrics.totalFines.toFixed(0)}`, tone: metrics.totalFines > 0 ? 'bad' : 'good' },
      {
        label: '差评率',
        value: metrics.totalReviews > 0 ? `${(metrics.negativeReviewRate * 100).toFixed(0)}%` : '—',
        tone: metrics.negativeReviewRate >= 0.25 ? 'bad' : 'good',
      },
      {
        label: '超时取消',
        value: `${metrics.overdueCancelled} 单`,
        tone: metrics.overdueCancelled > 0 ? 'bad' : 'good',
      },
      {
        label: '待回款',
        value: `$${metrics.pendingReceivable.toFixed(0)}`,
        tone: 'neutral',
      },
    ],
    attributions,
    noIssueFound: attributions.length === 0,
    epilogue: buildEndingEpilogue(state, resolvedReason, rating.grade),
  };
}
