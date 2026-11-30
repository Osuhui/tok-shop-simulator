// ============================================================
// 每日处理器注册表：把 advanceOneDay 的"上帝函数"拆为可插拔纯函数
// 新增业务系统（税务 / 办证 / 竞争 / 员工 ...）只需 push 一个 DayProcessor，
// 完全不动核心推进逻辑，便于扩展与维护。
//
// 记账约定（见 engine/cash.ts）：
// - 任何金币变动都通过 addCash 落账，processor 不再直接改 player.gold；
// - playerUpdateProcessor 必须放在注册表末尾：它负责把 player.day 推进到
//   当天，并从当日流水聚合出 todayRevenue / todayExpenses。
// ============================================================
import type { GameState, Order } from '../types';
import type { DailyFinanceReport } from '../systems/FinanceSystem';
import { SourcingSystem } from '../systems/SourcingSystem';
import { LogisticsSystem } from '../systems/LogisticsSystem';
import { FinanceSystem, applyInvestorShare, buildReport } from '../systems/FinanceSystem';
import { advanceCertificatesProcessor } from '../systems/TaskSystem';
import { taxProcessor } from '../systems/TaxSystem';
import { competitionProcessor } from '../systems/CompetitionSystem';
import { reputationProcessor } from '../systems/ReputationSystem';
import { employeeProcessor } from '../systems/EmployeeSystem';
import { customerServiceProcessor } from '../systems/CustomerInteractionSystem';
import { marketingProcessor } from '../systems/MarketingSystem';
import { loanProcessor } from '../systems/LoanSystem';
import { sourcingProcessor } from '../systems/SourcingTrendSystem';
import { achievementProcessor } from '../systems/AchievementSystem';
import { cleanupExpiredInsights } from '../systems/MarketResearchSystem';
import { claimOnboardingReward } from '../systems/OnboardingSystem';
import { addCash, ledgerForDay, summarizeLedger, operatingRevenue, round2 } from './cash';
import { cleanupExpiredRules, updatePreview } from './StoryDirector';

/** 单日推进过程中累积 / 传递的状态 */
export interface DayContext {
  state: GameState;
  day: number;
  newOrders: Order[];
  report: DailyFinanceReport | null;
  paymentReceived: number;
  overduePenalty: number;
  overdueCount: number;
  todayRevenue: number;
  todayExpenses: number;
  todayOrdersCount: number;
  /** 税务稽查风险达阈值（由 taxProcessor 置位，advanceOneDay 据此拉起 TAX_CHAIN） */
  auditTriggered: boolean;
}

/** 每日处理器：接收并传播 DayContext 的纯函数 */
export type DayProcessor = (ctx: DayContext, day: number) => DayContext;

const storyRuleCleanupProcessor: DayProcessor = (ctx) => ({
  ...ctx,
  state: cleanupExpiredRules(ctx.state),
});

const arrivalsProcessor: DayProcessor = (ctx) => ({
  ...ctx,
  state: { ...ctx.state, inventory: SourcingSystem.processArrivals(ctx.state.inventory, ctx.day) },
});

const orderStatusProcessor: DayProcessor = (ctx) => ({
  ...ctx,
  state: {
    ...ctx.state,
    orders: ctx.state.orders.map((o) => {
      if (o.status === 'shipped') return { ...o, status: 'inTransit' as const };
      if (o.status === 'inTransit' && ctx.day >= o.expectedPaymentDay - 7)
        return { ...o, status: 'delivered' as const };
      return o;
    }),
  },
});

const overdueProcessor: DayProcessor = (ctx) => {
  const { overdueOrders, totalPenalty } = LogisticsSystem.checkOverdueOrders(ctx.state.orders, ctx.day);
  const orders = ctx.state.orders.map((o) =>
    o.status === 'pending' && ctx.day > o.deadline ? { ...o, status: 'cancelled' as const } : o,
  );
  let state: GameState = { ...ctx.state, orders };
  // 新手宽容期：前 5 单完成前 或 开业前 7 天免逾期罚款（第一课不"被系统惩罚"）
  const newbieGrace = ctx.state.player.totalOrdersCompleted < 5 || ctx.day <= 7;
  if (overdueOrders.length > 0 && !newbieGrace && totalPenalty > 0) {
    state = addCash(state, -totalPenalty, 'fine', { day: ctx.day, label: '逾期罚款' });
  }
  return {
    ...ctx,
    state,
    overduePenalty: newbieGrace ? 0 : totalPenalty,
    overdueCount: overdueOrders.length,
  };
};

const financeProcessor: DayProcessor = (ctx) => {
  const { state, report, paymentReceived } = FinanceSystem.dailySettle(
    ctx.state,
    ctx.state.orders,
    ctx.state.inventory,
    ctx.day,
  );
  return { ...ctx, state, report, paymentReceived };
};

const organicProcessor: DayProcessor = (ctx) => {
  const newOrders = FinanceSystem.generateOrganicOrders(
    // 与原始 advanceOneDay 一致：传入的临时 state 中 player.day 已为新的一天
    { ...ctx.state, player: { ...ctx.state.player, day: ctx.day } },
    ctx.day,
  );
  const promotionCounts = new Map<string, number>();
  for (const order of newOrders) {
    if (order.promotionId) {
      promotionCounts.set(order.promotionId, (promotionCounts.get(order.promotionId) ?? 0) + 1);
    }
  }
  const promotions = promotionCounts.size === 0
    ? ctx.state.promotions
    : ctx.state.promotions.map((promotion) => promotionCounts.has(promotion.id)
      ? { ...promotion, generatedOrders: (promotion.generatedOrders ?? 0) + (promotionCounts.get(promotion.id) ?? 0) }
      : promotion);
  return { ...ctx, state: { ...ctx.state, promotions }, newOrders };
};

const influencerCooldownProcessor: DayProcessor = (ctx) => ({
  ...ctx,
  state: {
    ...ctx.state,
    influencers: ctx.state.influencers.map((inf) => {
      if (inf.status === 'coolingDown' && inf.cooldownRemaining > 0) {
        const newCool = inf.cooldownRemaining - 1;
        return {
          ...inf,
          cooldownRemaining: newCool,
          status: newCool <= 0 ? ('available' as const) : ('coolingDown' as const),
        };
      }
      return inf;
    }),
  },
});

/** 结算标记：已完成回款的订单打 paid（财务 processor 之前已经回款过账） */
const settleOrdersProcessor: DayProcessor = (ctx) => ({
  ...ctx,
  state: {
    ...ctx.state,
    orders: ctx.state.orders.map((o) =>
      o.status === 'delivered' && o.expectedPaymentDay <= ctx.day && !o.paid
        ? { ...o, paid: true }
        : o,
    ),
  },
});

/** 收尾：推进天数、更新健康/声誉/累计指标，并从当日流水聚合"今日"数字 */
const playerUpdateProcessor: DayProcessor = (ctx) => {
  const p = ctx.state.player;
  const summary = summarizeLedger(ledgerForDay(ctx.state, ctx.day));
  const player = {
    ...p,
    day: ctx.day,
    healthScore: clamp(
      p.healthScore - ctx.overdueCount * 0.2 + (ctx.overdueCount === 0 ? 0.1 : 0),
      0, 5,
    ),
    totalRevenue: round2(p.totalRevenue + summary.orderPayments),
    totalFines: round2(p.totalFines + (summary.expenses.fine ?? 0)),
    reputation: clamp(p.reputation + (ctx.overdueCount > 0 ? -5 : 1), 0, 100),
    totalOrdersCompleted: ctx.state.orders.filter((o) => o.paid).length,
  };
  return {
    ...ctx,
    state: { ...ctx.state, player },
    todayRevenue: operatingRevenue(summary),
    todayExpenses: summary.totalExpenses,
    todayOrdersCount: ctx.newOrders.length,
  };
};

const onboardingRewardProcessor: DayProcessor = (ctx) => ({
  ...ctx,
  state: claimOnboardingReward(ctx.state, ctx.day),
});

/** 故事线：清理过期规则、更新预告 */
const storyDirectorProcessor: DayProcessor = (ctx) => ({
  ...ctx,
  state: updatePreview(ctx.state),
});

/** 选品研究：清理过期的洞察和增益 */
const insightCleanupProcessor: DayProcessor = (ctx) => ({
  ...ctx,
  state: cleanupExpiredInsights(ctx.state),
});

/** 处理器分组配置 */
interface ProcessorGroup {
  name: string;
  processors: DayProcessor[];
  /** 执行频率：1=每帧，N=每N帧执行一次 */
  frequency: number;
}

/** 核心处理器组：每帧必须执行（影响订单、财务、玩家状态、每日逻辑） */
const CORE_PROCESSORS: DayProcessor[] = [
  storyRuleCleanupProcessor,
  arrivalsProcessor,
  orderStatusProcessor,
  overdueProcessor,
  financeProcessor,
  settleOrdersProcessor,
  organicProcessor,
  influencerCooldownProcessor,
  competitionProcessor,
  taxProcessor,
  reputationProcessor,
  employeeProcessor,
  customerServiceProcessor,
  marketingProcessor,
  loanProcessor,
  advanceCertificatesProcessor,
  onboardingRewardProcessor,
  storyDirectorProcessor,
];

/** 扩展处理器组：每3帧执行（低频检测类） */
const EXTENDED_PROCESSORS: DayProcessor[] = [
  sourcingProcessor,      // 采购趋势（每周更新即可）
  achievementProcessor,   // 成就检测（每3天检查一次）
  insightCleanupProcessor, // 洞察清理（每3天清理一次）
];

/** 处理器分组配置 */
const PROCESSOR_GROUPS: ProcessorGroup[] = [
  { name: 'core', processors: CORE_PROCESSORS, frequency: 1 },
  { name: 'extended', processors: EXTENDED_PROCESSORS, frequency: 3 },
];

/** 性能监控数据 */
export interface ProcessorPerformance {
  groupName: string;
  executionTime: number;
  lastExecutedDay: number;
  totalExecutions: number;
}

/** 性能监控状态 */
const performanceMonitor: Map<string, ProcessorPerformance> = new Map();
let enablePerformanceMonitoring = false;

/** 启用/禁用性能监控 */
export function setPerformanceMonitoring(enabled: boolean): void {
  enablePerformanceMonitoring = enabled;
  if (!enabled) {
    performanceMonitor.clear();
  }
}

/** 获取性能监控数据 */
export function getPerformanceData(): ProcessorPerformance[] {
  return Array.from(performanceMonitor.values());
}

/** 重置性能监控数据 */
export function resetPerformanceData(): void {
  performanceMonitor.clear();
}

/** 注册表：后续内容 Sprint 只需 push 新的 processor 即可扩展每日逻辑 */
export const DAY_PROCESSORS: DayProcessor[] = [
  ...CORE_PROCESSORS,
  ...EXTENDED_PROCESSORS,
  playerUpdateProcessor, // 必须在最后
];

/** 运行一整天，返回推进后的 DayContext（state 已含当日全部变更，newOrders 尚未并入 orders） */
export function runDay(state: GameState, day: number): DayContext {
  const ctx: DayContext = {
    state: { ...state, player: { ...state.player, day } },
    day,
    newOrders: [],
    report: null,
    paymentReceived: 0,
    overduePenalty: 0,
    overdueCount: 0,
    todayRevenue: 0,
    todayExpenses: 0,
    todayOrdersCount: 0,
    auditTriggered: false,
  };

  // 按分组执行处理器，根据频率决定是否执行
  let result = ctx;
  for (const group of PROCESSOR_GROUPS) {
    // 检查是否应该执行此分组（根据频率）
    if (day % group.frequency !== 0) {
      continue;
    }

    const startTime = enablePerformanceMonitoring ? performance.now() : 0;

    // 执行分组内的所有处理器
    result = group.processors.reduce((c, p) => p(c, day), result);

    // 记录性能数据
    if (enablePerformanceMonitoring) {
      const executionTime = performance.now() - startTime;
      const existing = performanceMonitor.get(group.name);
      performanceMonitor.set(group.name, {
        groupName: group.name,
        executionTime,
        lastExecutedDay: day,
        totalExecutions: (existing?.totalExecutions ?? 0) + 1,
      });
    }
  }

  // 日报必须在所有会改变现金的 processor 完成后聚合，否则工资、运费、
  // 营销续费和贷款罚息不会进入 report，first_loss 也会读到中途快照。
  result = { ...result, state: applyInvestorShare(result.state, day) };
  const finalSummary = summarizeLedger(ledgerForDay(result.state, day));
  result = { ...result, report: buildReport(day, finalSummary) };
  if (finalSummary.netProfit < 0 && !result.state.storyFlags.first_loss) {
    result = {
      ...result,
      state: {
        ...result.state,
        storyFlags: { ...result.state.storyFlags, first_loss: true },
      },
    };
  }

  // playerUpdateProcessor 必须每帧执行（在最後）
  const playerStartTime = enablePerformanceMonitoring ? performance.now() : 0;
  result = playerUpdateProcessor(result, day);
  
  if (enablePerformanceMonitoring) {
    const executionTime = performance.now() - playerStartTime;
    const existing = performanceMonitor.get('playerUpdate');
    performanceMonitor.set('playerUpdate', {
      groupName: 'playerUpdate',
      executionTime,
      lastExecutedDay: day,
      totalExecutions: (existing?.totalExecutions ?? 0) + 1,
    });
  }

  return result;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}
