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
import { loanProcessor, loanDueReminderProcessor, getOverdueLoans } from '../systems/LoanSystem';
import { sourcingProcessor } from '../systems/SourcingTrendSystem';
import { achievementProcessor } from '../systems/AchievementSystem';
import { cleanupExpiredInsights } from '../systems/MarketResearchSystem';
import { claimOnboardingReward } from '../systems/OnboardingSystem';
import { storyEffectProcessor } from '../systems/StoryEffectSystem';
import { storyFollowUpProcessor } from '../systems/StoryFollowUpSystem';
import { relationshipProcessor } from '../systems/RelationshipSystem';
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
  const hasOverdueLoans = getOverdueLoans(ctx.state, ctx.day).length > 0;
  const player = {
    ...p,
    day: ctx.day,
    healthScore: clamp(
      p.healthScore - ctx.overdueCount * 0.2 + (ctx.overdueCount === 0 && !hasOverdueLoans ? 0.1 : 0),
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

/**
 * 每日处理器注册表（唯一事实来源）：新增玩法只需在这里 push 一个纯函数即可，
 * 不需要改 runDay。全部每日执行；曾经的"每 3 天跳一次"的分组会让成就解锁晚 2 天、
 * 季节展示滞后，已移除。
 * 注意：playerUpdateProcessor 不在此列表——它必须在日报聚合之后单独调用一次（见 runDay 末尾）。
 */
export const DAY_PROCESSORS: DayProcessor[] = [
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
  loanDueReminderProcessor,
  advanceCertificatesProcessor,
  onboardingRewardProcessor,
  relationshipProcessor,   // 经营行为累计关系信任（需在剧情调度前）
  storyDirectorProcessor,
  storyEffectProcessor,    // 剧情延后效果（如 D30 补贴审批）
  storyFollowUpProcessor,  // 剧情选择 3~5 天后回访（只读账本，不改数值）
  sourcingProcessor,       // 季节 / 热门品类切换
  achievementProcessor,    // 成就检测（纯观测）
  insightCleanupProcessor, // 选品研究洞察/增益过期清理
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

  let result = DAY_PROCESSORS.reduce((c, p) => p(c, day), ctx);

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

  // playerUpdateProcessor 必须在最后单独执行（推进天数、健康/声誉、从当日流水聚合今日数字）
  result = playerUpdateProcessor(result, day);

  return result;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}
