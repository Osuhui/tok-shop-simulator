// ============================================================
// 客户互动系统：评价回复、声誉影响、复购率提升
// ============================================================
import type { GameState, Review, ReplyOptionType, ReplyEffect } from '../types';
import { round2, addCash } from '../engine/cash';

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

  // 扣除成本
  let newState = state;
  if (effect.cost > 0) {
    newState = addCash(newState, -effect.cost, `reply_cost_${reviewId}`);
  }

  // 更新评价
  const updatedReview: Review = {
    ...review,
    reply: option.label,
    replyType,
    repliedAt: state.player.day,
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
