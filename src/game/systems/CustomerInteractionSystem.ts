// ============================================================
// 客户互动系统：评价回复、声誉影响、复购率提升
// ============================================================
import type { GameState, Review, ReplyOptionType, ReplyEffect } from '../types';
import { addCash } from '../engine/cash';
import type { DayProcessor } from '../engine/DayProcessor';
import { appendNotification } from './NotificationSystem';

export const REVIEW_GRACE_DAYS = 3;
export const REVIEWS_PER_REPUTATION_PENALTY = 10;
export const MAX_DAILY_REVIEW_PENALTY = 2;
export const CS_DAILY_REPLY_CAPACITY = 8;
const CS_MAX_LEVEL_BONUS = 4;

export function getCustomerServiceCapacity(state: GameState): number {
  const csCount = state.employees.filter((employee) => employee.role === 'cs').length;
  const levelBonus = Math.min(
    CS_MAX_LEVEL_BONUS,
    Math.max(0, Math.floor((state.player.shopLevel - 2) / 2) * 2),
  );
  return csCount * (CS_DAILY_REPLY_CAPACITY + levelBonus);
}

export interface ReviewBacklog {
  unrepliedCount: number;
  overdueNegativeCount: number;
  dailyReputationPenalty: number;
  nextThreshold: number;
  csReplyCapacity: number;
  csRepliedToday: number;
  recentDailyInflow: number;
  projectedDailyChange: number;
}

/** 回复选项定义 */
interface ReplyOption {
  type: ReplyOptionType;
  label: string;
  description: string;
  applicableSentiments: Review['sentiment'][];
  effect: ReplyEffect;
}

/** 可用回复选项库 */
export const REPLY_OPTIONS: ReplyOption[] = [
  {
    type: 'thank_you',
    label: '感谢回复',
    description: '感谢客户的评价',
    applicableSentiments: ['positive', 'neutral', 'negative'],
    effect: { reputationDelta: 1, conversionBoost: 0.05, cost: 0 },
  },
  {
    type: 'apologize',
    label: '道歉安抚',
    description: '为不好的体验道歉并承诺改进',
    applicableSentiments: ['negative', 'neutral'],
    effect: { reputationDelta: 3, conversionBoost: 0.1, cost: 0 },
  },
  {
    type: 'offer_coupon',
    label: '发送优惠券',
    description: '提供小额优惠券以挽回客户（成本 $5）',
    applicableSentiments: ['negative', 'neutral'],
    effect: { reputationDelta: 5, conversionBoost: 0.25, cost: 5 },
  },
  {
    type: 'invite_return',
    label: '邀请回购',
    description: '热情邀请客户再次光临',
    applicableSentiments: ['positive'],
    effect: { reputationDelta: 2, conversionBoost: 0.15, cost: 0 },
  },
];

/** 获取某条评价可用的回复选项 */
export function getAvailableReplies(sentiment: Review['sentiment']): ReplyOption[] {
  return REPLY_OPTIONS.filter(opt => opt.applicableSentiments.includes(sentiment));
}

/** 回复效果计算（考虑店铺等级加成） */
function calculateEffect(option: ReplyOption, shopLevel: number): ReplyEffect {
  // 高等级店铺回复效果更好（每级+10%，上限50%）
  const levelBonus = 1 + Math.min(shopLevel * 0.1, 0.5);
  return {
    reputationDelta: Math.round(option.effect.reputationDelta * levelBonus),
    conversionBoost: option.effect.conversionBoost * levelBonus,
    cost: option.effect.cost,
  };
}

/** 回复评价 */
export function replyToReview(
  state: GameState,
  reviewId: string,
  replyType: ReplyOptionType,
  replySource: Review['replySource'] = 'player',
  day: number = state.player.day,
): { success: boolean; error?: string; state: GameState } {
  const review = state.reviews.find(r => r.id === reviewId);
  if (!review) {
    return { success: false, error: '评价不存在', state };
  }

  if (review.reply) {
    return { success: false, error: '该评价已回复', state };
  }

  const option = REPLY_OPTIONS.find(o => o.type === replyType);
  if (!option) {
    return { success: false, error: '无效的回复类型', state };
  }

  if (!option.applicableSentiments.includes(review.sentiment)) {
    return { success: false, error: '该回复不适用于此评价', state };
  }

  const effect = calculateEffect(option, state.player.shopLevel);

  // 检查资金（如果有成本）
  if (effect.cost > 0 && state.player.gold < effect.cost) {
    return { success: false, error: '资金不足', state };
  }

  // 扣除成本（优惠券等）——必须走封闭的 CashKind 科目，否则账本恒等式失效
  let newState = state;
  if (effect.cost > 0) {
    newState = addCash(newState, -effect.cost, 'customerService', { label: `回复评价：${option.label}` });
  }

  // 更新评价
  const updatedReview: Review = {
    ...review,
    reply: option.label,
    replyType,
    repliedAt: day,
    replySource,
  };

  const updatedReviews = newState.reviews.map(r => r.id === reviewId ? updatedReview : r);

  // 应用声誉效果
  const newReputation = Math.max(0, Math.min(100, newState.player.reputation + effect.reputationDelta));

  newState = {
    ...newState,
    reviews: updatedReviews,
    player: {
      ...newState.player,
      reputation: newReputation,
    },
  };

  return { success: true, state: newState };
}

/** 获取未回复评价数量 */
export function getUnrepliedReviews(state: GameState): number {
  return state.reviews.filter(r => !r.reply).length;
}

export function analyzeReviewBacklog(state: GameState, day: number = state.player.day): ReviewBacklog {
  const unreplied = state.reviews.filter((review) => !review.reply);
  const overdueNegativeCount = unreplied.filter(
    (review) => review.sentiment === 'negative' && day - review.day >= REVIEW_GRACE_DAYS,
  ).length;
  const csReplyCapacity = getCustomerServiceCapacity(state);
  const csRepliedToday = state.reviews.filter(
    (review) => review.replySource === 'employee' && review.repliedAt === day,
  ).length;
  const recentReviewCount = state.reviews.filter(
    (review) => review.day <= day && review.day > day - 7,
  ).length;
  const recentDailyInflow = recentReviewCount / 7;
  return {
    unrepliedCount: unreplied.length,
    overdueNegativeCount,
    dailyReputationPenalty: Math.min(
      MAX_DAILY_REVIEW_PENALTY,
      Math.floor(overdueNegativeCount / REVIEWS_PER_REPUTATION_PENALTY),
    ),
    nextThreshold: (Math.floor(overdueNegativeCount / REVIEWS_PER_REPUTATION_PENALTY) + 1)
      * REVIEWS_PER_REPUTATION_PENALTY,
    csReplyCapacity,
    csRepliedToday,
    recentDailyInflow,
    projectedDailyChange: recentDailyInflow - csReplyCapacity,
  };
}

const AUTO_REPLY_TYPES: Record<Review['sentiment'], ReplyOptionType> = {
  negative: 'apologize',
  neutral: 'thank_you',
  positive: 'invite_return',
};

const BACKLOG_WARNING_TITLE = '💬 差评回复积压';

export function customerServiceProcessorFn(state: GameState, day: number): GameState {
  let next = state;
  const capacity = getCustomerServiceCapacity(state);

  if (capacity > 0) {
    const sentimentPriority: Record<Review['sentiment'], number> = { negative: 0, neutral: 1, positive: 2 };
    const queue = state.reviews
      .filter((review) => !review.reply)
      .sort((a, b) =>
        sentimentPriority[a.sentiment] - sentimentPriority[b.sentiment] || a.day - b.day,
      );

    for (const review of queue.slice(0, capacity)) {
      const result = replyToReview(next, review.id, AUTO_REPLY_TYPES[review.sentiment], 'employee', day);
      if (result.success) next = result.state;
    }
  }

  const backlog = analyzeReviewBacklog(next, day);
  if (backlog.dailyReputationPenalty > 0) {
    next = {
      ...next,
      player: {
        ...next.player,
        reputation: Math.max(0, next.player.reputation - backlog.dailyReputationPenalty),
      },
    };

    const lastWarningDay = next.notifications
      .filter((notification) => notification.title === BACKLOG_WARNING_TITLE && notification.day !== undefined)
      .reduce((latest, notification) => Math.max(latest, notification.day!), -Infinity);
    if (day - lastWarningDay >= 5) {
      next = {
        ...next,
        notifications: appendNotification(next.notifications, {
          id: `notif-review-backlog-${day}`,
          title: BACKLOG_WARNING_TITLE,
          message: `${backlog.overdueNegativeCount} 条差评满 ${REVIEW_GRACE_DAYS} 天未回复，今日额外损失 ${backlog.dailyReputationPenalty} 点声誉。优先回复差评，或雇佣客服；客服基础产能为每人 ${CS_DAILY_REPLY_CAPACITY} 条，并随店铺等级提升。`,
          type: 'warning',
          timestamp: day,
          day,
          read: false,
        }),
      };
    }
  }

  return next;
}

export const customerServiceProcessor: DayProcessor = (ctx) => ({
  ...ctx,
  state: customerServiceProcessorFn(ctx.state, ctx.day),
});

/** 获取最近的评价（按日期倒序） */
export function getRecentReviews(state: GameState, limit: number = 10): Review[] {
  return [...state.reviews]
    .sort((a, b) => b.day - a.day)
    .slice(0, limit);
}

/** 计算回复带来的复购率加成（供其他系统使用） */
export function getReplyConversionBoost(state: GameState): number {
  // 统计最近7天内回复的评价
  const recentReplies = state.reviews.filter(
    r => r.reply && r.repliedAt && state.player.day - r.repliedAt <= 7
  );

  if (recentReplies.length === 0) return 0;

  // 累加所有回复的转化加成（取 diminishing returns）
  const totalBoost = recentReplies.reduce((sum, r) => {
    const option = REPLY_OPTIONS.find(o => o.type === r.replyType);
    if (!option) return sum;
    const effect = calculateEffect(option, state.player.shopLevel);
    return sum + effect.conversionBoost;
  }, 0);

  // 使用对数递减，避免叠加过多
  return Math.log1p(totalBoost) / Math.log1p(1); // 归一化到合理范围
}
