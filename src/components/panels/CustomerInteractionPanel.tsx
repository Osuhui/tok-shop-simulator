import React, { useEffect, useState } from 'react';
import { useGameStore } from '../../stores/gameStore';
import { Modal } from '../ui/Modal';
import {
  analyzeReviewBacklog,
  getRecentReviews,
  getAvailableReplies,
  REVIEW_GRACE_DAYS,
  REVIEWS_PER_REPUTATION_PENALTY,
  MAX_DAILY_REVIEW_PENALTY,
} from '../../game/systems/CustomerInteractionSystem';
import type { Review, ReplyOptionType } from '../../game/types';

interface Props {
  onClose: () => void;
}

export const CustomerInteractionPanel: React.FC<Props> = ({ onClose }) => {
  const reviews = useGameStore(s => s.reviews);
  const day = useGameStore(s => s.player.day);
  const replyReview = useGameStore(s => s.replyReview);
  const [selectedReviewId, setSelectedReviewId] = useState<string | null>(null);
  const [filter, setFilter] = useState<'overdue' | 'unreplied' | 'all' | 'replied'>('overdue');
  const [visibleCount, setVisibleCount] = useState(50);

  const backlog = analyzeReviewBacklog(useGameStore.getState(), day);
  const unrepliedCount = backlog.unrepliedCount;
  const sortedReviews = getRecentReviews(useGameStore.getState(), reviews.length);
  const selectedReview = selectedReviewId
    ? reviews.find(review => review.id === selectedReviewId) ?? null
    : null;

  useEffect(() => {
    if (selectedReviewId && (!selectedReview || selectedReview.reply)) {
      setSelectedReviewId(null);
    }
  }, [selectedReview, selectedReviewId]);

  const matchingReviews = sortedReviews.filter(r => {
    if (filter === 'overdue') {
      return !r.reply && r.sentiment === 'negative' && day - r.day >= REVIEW_GRACE_DAYS;
    }
    if (filter === 'unreplied') return !r.reply;
    if (filter === 'replied') return !!r.reply;
    return true;
  });
  const filteredReviews = filter === 'overdue'
    ? matchingReviews
    : matchingReviews.slice(0, visibleCount);
  const hasMoreReviews = filter !== 'overdue' && matchingReviews.length > filteredReviews.length;

  const handleReply = (reviewId: string, replyType: ReplyOptionType) => {
    const result = replyReview(reviewId, replyType);
    if (result.success) {
      setSelectedReviewId(null);
      return;
    }

    const latestReview = useGameStore.getState().reviews.find(review => review.id === reviewId);
    if (!latestReview || latestReview.reply) {
      setSelectedReviewId(null);
    }
  };

  const handleFilterChange = (nextFilter: typeof filter) => {
    setFilter(nextFilter);
    setVisibleCount(50);
  };

  const getSentimentColor = (sentiment: Review['sentiment']) => {
    switch (sentiment) {
      case 'positive': return 'text-green-400 bg-green-500/10';
      case 'neutral': return 'text-yellow-400 bg-yellow-500/10';
      case 'negative': return 'text-red-400 bg-red-500/10';
    }
  };

  const getSentimentIcon = (sentiment: Review['sentiment']) => {
    switch (sentiment) {
      case 'positive': return '👍';
      case 'neutral': return '😐';
      case 'negative': return '👎';
    }
  };

  const getSentimentLabel = (sentiment: Review['sentiment']) => {
    switch (sentiment) {
      case 'positive': return '好评';
      case 'neutral': return '中评';
      case 'negative': return '差评';
    }
  };

  return (
    <Modal isOpen title="客户互动" onClose={onClose} maxWidth="max-w-2xl">
      <div className="space-y-4">
        <div className={`rounded-lg border p-3 text-xs ${
          backlog.dailyReputationPenalty > 0
            ? 'border-rose-500/40 bg-rose-500/10 text-rose-200'
            : 'border-slate-700 bg-slate-800/50 text-slate-400'
        }`}>
          {backlog.dailyReputationPenalty > 0 ? (
            <>当前每天额外损失 <strong>{backlog.dailyReputationPenalty}</strong> 点声誉。优先清理超时差评，避免口碑持续下滑。</>
          ) : (
            <>暂无超时差评处罚。差评满 {REVIEW_GRACE_DAYS} 天未回复才会累积声誉债务。</>
          )}
          <div className="mt-1 text-slate-400">
            每 {REVIEWS_PER_REPUTATION_PENALTY} 条超时差评每天 -1 声誉，最多 -{MAX_DAILY_REVIEW_PENALTY}；
            客服今日已处理 {backlog.csRepliedToday} 条，总日容量 {backlog.csReplyCapacity} 条。
          </div>
          <div className={`mt-1 ${backlog.projectedDailyChange > 0 ? 'text-rose-300' : 'text-emerald-300'}`}>
            近 7 日日均流入 {backlog.recentDailyInflow.toFixed(1)} 条；按当前产能预计每日净增长 {backlog.projectedDailyChange > 0 ? '+' : ''}{backlog.projectedDailyChange.toFixed(1)} 条。
          </div>
        </div>

        {/* 统计信息 */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="bg-slate-800/50 rounded-lg p-3 text-center">
            <div className="text-2xl font-bold text-purple-400">{reviews.length}</div>
            <div className="text-xs text-slate-400">总评价数</div>
          </div>
          <div className="bg-slate-800/50 rounded-lg p-3 text-center">
            <div className="text-2xl font-bold text-amber-400">{unrepliedCount}</div>
            <div className="text-xs text-slate-400">待回复</div>
          </div>
          <div className="bg-slate-800/50 rounded-lg p-3 text-center">
            <div className="text-2xl font-bold text-rose-400">{backlog.overdueNegativeCount}</div>
            <div className="text-xs text-slate-400">超时差评</div>
          </div>
          <div className="bg-slate-800/50 rounded-lg p-3 text-center">
            <div className="text-2xl font-bold text-green-400">{reviews.length - unrepliedCount}</div>
            <div className="text-xs text-slate-400">已回复</div>
          </div>
        </div>

        {/* 筛选器 */}
        <div className="flex flex-wrap gap-2">
          {(['overdue', 'unreplied', 'all', 'replied'] as const).map(f => (
            <button
              key={f}
              onClick={() => handleFilterChange(f)}
              className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-all ${
                filter === f
                  ? 'bg-purple-600 text-white'
                  : 'bg-slate-800 text-slate-400 hover:bg-slate-700'
              }`}
            >
              {f === 'overdue' ? `超时差评 ${backlog.overdueNegativeCount}` : f === 'unreplied' ? '待回复' : f === 'all' ? '全部' : '已回复'}
            </button>
          ))}
        </div>

        {/* 评价列表 */}
        <div className="space-y-2 max-h-96 overflow-y-auto">
          {filteredReviews.length === 0 ? (
            <div className="text-center py-8 text-slate-500">
              暂无评价
            </div>
          ) : (
            filteredReviews.map(review => (
              <div
                key={review.id}
                className="bg-slate-800/50 rounded-lg p-3 hover:bg-slate-800 transition-all"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex-1">
                    <div className="flex items-center gap-2 mb-1">
                      <span className={`px-2 py-0.5 rounded text-xs font-medium ${getSentimentColor(review.sentiment)}`}>
                        {getSentimentIcon(review.sentiment)} {getSentimentLabel(review.sentiment)}
                      </span>
                      <span className="text-xs text-slate-500">第 {review.day} 天</span>
                      {review.reply && (
                        <span className="text-xs text-green-400">
                          ✓ {review.replySource === 'employee' ? '客服已自动回复' : '已回复'}
                        </span>
                      )}
                    </div>
                    <div className="text-sm text-slate-300 mb-2">{review.comment}</div>
                    {review.reply && (
                      <div className="text-xs text-purple-300 bg-purple-500/10 rounded p-2 mt-2">
                        <span className="font-medium">我的回复：</span>{review.reply}
                        {review.repliedAt && (
                          <span className="text-slate-500 ml-2">(第 {review.repliedAt} 天)</span>
                        )}
                      </div>
                    )}
                  </div>
                  {!review.reply && (
                    <button
                      onClick={() => setSelectedReviewId(review.id)}
                      className="shrink-0 px-3 py-1.5 bg-purple-600 hover:bg-purple-700 text-white text-sm rounded-lg transition-all"
                    >
                      回复
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>

        {hasMoreReviews && (
          <button
            onClick={() => setVisibleCount(count => count + 50)}
            className="w-full px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 text-sm rounded-lg transition-all"
          >
            加载更多
          </button>
        )}

        {/* 回复弹窗 */}
        {selectedReview && !selectedReview.reply && (
          <Modal
            isOpen
            title="回复评价"
            onClose={() => setSelectedReviewId(null)}
            maxWidth="max-w-md"
          >
            <div className="space-y-4">
              <div className="bg-slate-800/50 rounded-lg p-3">
                <div className="flex items-center gap-2 mb-2">
                  <span className={`px-2 py-0.5 rounded text-xs font-medium ${getSentimentColor(selectedReview.sentiment)}`}>
                    {getSentimentIcon(selectedReview.sentiment)} {getSentimentLabel(selectedReview.sentiment)}
                  </span>
                  <span className="text-xs text-slate-500">第 {selectedReview.day} 天</span>
                </div>
                <div className="text-sm text-slate-300">{selectedReview.comment}</div>
              </div>

              <div className="space-y-2">
                <div className="text-sm font-medium text-slate-300">选择回复方式：</div>
                {getAvailableReplies(selectedReview.sentiment).map(option => (
                  <button
                    key={option.type}
                    onClick={() => handleReply(selectedReview.id, option.type)}
                    className="w-full bg-slate-800 hover:bg-slate-700 rounded-lg p-3 text-left transition-all"
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span className="font-medium text-purple-400">{option.label}</span>
                      {option.effect.cost > 0 && (
                        <span className="text-xs text-rose-400">成本 ${option.effect.cost}</span>
                      )}
                    </div>
                    <div className="text-xs text-slate-400">{option.description}</div>
                    <div className="flex gap-3 mt-2 text-xs">
                      <span className="text-green-400">声誉 +{option.effect.reputationDelta}</span>
                      <span className="text-blue-400">复购率 +{Math.round(option.effect.conversionBoost * 100)}%</span>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </Modal>
        )}
      </div>
    </Modal>
  );
};
