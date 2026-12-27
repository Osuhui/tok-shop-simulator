// ============================================================
// 剧情延后效果结算：把剧情选择里「稍后生效」的承诺真正落地
// - 学生「申请补贴」：D30 判定一次，50% 得 $2,000
// ============================================================
import type { DayProcessor } from '../engine/DayProcessor';
import { applyCommands } from '../engine/EffectBus';
import { appendNotification } from './NotificationSystem';

export const GRANT_CHECK_DAY = 30;
export const GRANT_AMOUNT = 2000;
export const GRANT_CHANCE = 0.5;

export const storyEffectProcessor: DayProcessor = (ctx) => {
  let state = ctx.state;

  // 学生身份：申请补贴 → D30 判定（pending_grant 由开场剧情写入）
  if (
    state.storyFlags?.pending_grant &&
    !state.storyFlags.grant_resolved &&
    ctx.day >= GRANT_CHECK_DAY
  ) {
    const approved = Math.random() < GRANT_CHANCE;
    if (approved) {
      state = applyCommands(state, [
        { type: 'gold', value: GRANT_AMOUNT, description: '创业补贴到账' },
      ]);
    }
    state = {
      ...state,
      storyFlags: { ...state.storyFlags, pending_grant: false, grant_resolved: true },
      notifications: appendNotification(state.notifications, {
        id: `grant-${ctx.day}`,
        title: approved ? '🎓 补贴到账' : '🎓 补贴未通过',
        message: approved
          ? `创业补贴审批通过：+$${GRANT_AMOUNT.toLocaleString()}。`
          : '这一轮创业补贴没有批下来，继续靠经营现金流。',
        type: approved ? 'success' : 'warning',
        timestamp: Date.now(),
        day: ctx.day,
        read: false,
      }),
    };
  }

  if (state === ctx.state) return ctx;
  return { ...ctx, state };
};
