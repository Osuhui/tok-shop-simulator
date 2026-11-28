import { describe, expect, it } from 'vitest';
import {
  analyzeReviewBacklog,
  customerServiceProcessorFn,
  replyToReview,
} from './CustomerInteractionSystem';
import { createTestState } from '../testFixtures';
import type { GameState, Review, ReviewSentiment } from '../types';

function makeReview(
  id: string,
  sentiment: ReviewSentiment,
  day: number,
  overrides: Partial<Review> = {},
): Review {
  return { id, orderId: `order-${id}`, sentiment, day, comment: sentiment, ...overrides };
}

function stateWithReviews(reviews: Review[], overrides: Partial<GameState> = {}): GameState {
  const base = createTestState({ player: { ...createTestState().player, day: 10, reputation: 50 } });
  return { ...base, reviews, ...overrides };
}

describe('客服与评价积压', () => {
  it('差评满 3 天才计债，每 10 条每天扣 1 点声誉，最多扣 2 点', () => {
    const recent = makeReview('recent', 'negative', 8);
    expect(analyzeReviewBacklog(stateWithReviews([recent])).dailyReputationPenalty).toBe(0);

    const nine = Array.from({ length: 9 }, (_, i) => makeReview(`n${i}`, 'negative', 7));
    expect(analyzeReviewBacklog(stateWithReviews(nine)).dailyReputationPenalty).toBe(0);
    expect(analyzeReviewBacklog(stateWithReviews([...nine, makeReview('n9', 'negative', 7)])).dailyReputationPenalty).toBe(1);

    const twenty = Array.from({ length: 20 }, (_, i) => makeReview(`n${i}`, 'negative', 7));
    expect(analyzeReviewBacklog(stateWithReviews(twenty)).dailyReputationPenalty).toBe(2);

    const many = Array.from({ length: 100 }, (_, i) => makeReview(`n${i}`, 'negative', 7));
    expect(analyzeReviewBacklog(stateWithReviews(many)).dailyReputationPenalty).toBe(2);
  });

  it('好评和中评积压不扣声誉，手动回复差评会立即消除对应债务', () => {
    const reviews = [
      ...Array.from({ length: 20 }, (_, i) => makeReview(`p${i}`, 'positive', 1)),
      ...Array.from({ length: 20 }, (_, i) => makeReview(`m${i}`, 'neutral', 1)),
      makeReview('negative', 'negative', 1),
    ];
    const state = stateWithReviews(reviews);
    expect(analyzeReviewBacklog(state).dailyReputationPenalty).toBe(0);

    const tenNegative = Array.from({ length: 10 }, (_, i) => makeReview(`n${i}`, 'negative', 1));
    const replied = replyToReview(stateWithReviews(tenNegative), 'n0', 'apologize').state;
    expect(analyzeReviewBacklog(replied).dailyReputationPenalty).toBe(0);
  });

  it('客服优先回复最老的差评，每天每人基础处理 8 条且不发送付费优惠券', () => {
    const reviews = [
      ...Array.from({ length: 6 }, (_, i) => makeReview(`positive-${i}`, 'positive', 1)),
      makeReview('positive', 'positive', 1),
      makeReview('negative-new', 'negative', 6),
      makeReview('negative-old', 'negative', 2),
      makeReview('neutral', 'neutral', 1),
      makeReview('negative-mid', 'negative', 4),
    ];
    const state = stateWithReviews(reviews, {
      employees: [{ id: 'cs1', role: 'cs', name: '客服专员', salary: 200, hiredDay: 1 }],
    });
    const next = customerServiceProcessorFn(state, 10);
    const replied = next.reviews.filter((review) => review.reply);

    expect(replied).toHaveLength(8);
    expect(replied.filter((review) => review.sentiment === 'negative').map((review) => review.id).sort()).toEqual([
      'negative-mid',
      'negative-new',
      'negative-old',
    ]);
    expect(replied.every((review) =>
      review.replySource === 'employee' && review.repliedAt === 10 && review.replyType !== 'offer_coupon',
    )).toBe(true);
    expect(next.player.gold).toBe(state.player.gold);
    expect(next.player.reputation).toBe(68);
    expect(analyzeReviewBacklog(next).dailyReputationPenalty).toBe(0);
    expect(analyzeReviewBacklog(next).csRepliedToday).toBe(8);
  });

  it('客服产能随店铺等级提升，并给出积压净增长', () => {
    const state = stateWithReviews([], {
      employees: [{ id: 'cs1', role: 'cs', name: '客服专员', salary: 200, hiredDay: 1 }],
    });

    expect(analyzeReviewBacklog(state).csReplyCapacity).toBe(8);
    expect(analyzeReviewBacklog({
      ...state,
      player: { ...state.player, shopLevel: 4 },
    }).csReplyCapacity).toBe(10);
    expect(analyzeReviewBacklog({
      ...state,
      player: { ...state.player, shopLevel: 10 },
    }).csReplyCapacity).toBe(12);

    const withInflow = {
      ...state,
      reviews: Array.from({ length: 14 }, (_, i) => makeReview(`r${i}`, 'positive', 4 + (i % 7))),
    };
    const backlog = analyzeReviewBacklog(withInflow, 10);
    expect(backlog.recentDailyInflow).toBe(2);
    expect(backlog.projectedDailyChange).toBe(-6);
  });

  it('无客服时处罚有上限、不击穿零声誉，并给出可行动的节流警告', () => {
    const reviews = Array.from({ length: 30 }, (_, i) => makeReview(`n${i}`, 'negative', 1));
    const state = stateWithReviews(reviews, {
      player: { ...createTestState().player, day: 10, reputation: 1 },
    });
    const next = customerServiceProcessorFn(state, 10);

    expect(next.player.reputation).toBe(0);
    expect(next.notifications.find((notification) => notification.title === '💬 差评回复积压')?.message).toContain('30 条差评');
    expect(next.notifications.find((notification) => notification.title === '💬 差评回复积压')?.message).toContain('额外损失 2 点声誉');

    const nextDay = customerServiceProcessorFn(next, 11);
    expect(nextDay.notifications).toHaveLength(next.notifications.length);
    const reminder = customerServiceProcessorFn(nextDay, 15);
    expect(reminder.notifications).toHaveLength(next.notifications.length + 1);
  });
});
