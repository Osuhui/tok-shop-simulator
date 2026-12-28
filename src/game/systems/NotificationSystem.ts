import type { Notification } from '../types';

export const NOTIFICATION_LIMIT = 50;

/** 会改变决策的通知：危险/警告（缺货、逾期、健康分、资金风险等） */
export function isActionableNotification(item: Notification): boolean {
  return item.type === 'danger' || item.type === 'warning';
}

/** 顶栏角标只提示「待处理」，经营流水/成就等记录留在通知中心二级分组 */
export function countActionableUnread(notifications: readonly Notification[]): number {
  return notifications.filter((item) => !item.read && isActionableNotification(item)).length;
}

export function appendNotification(
  notifications: readonly Notification[],
  notification: Notification,
): Notification[] {
  const next = [notification, ...notifications];
  if (next.length <= NOTIFICATION_LIMIT) return next;

  const critical = next.filter((item) => item.type === 'danger' || item.type === 'warning');
  const routine = next.filter((item) => item.type !== 'danger' && item.type !== 'warning');
  const keptCritical = critical.slice(0, NOTIFICATION_LIMIT);
  const keptRoutine = routine.slice(0, NOTIFICATION_LIMIT - keptCritical.length);
  const keptIds = new Set([...keptCritical, ...keptRoutine].map((item) => item.id));

  return next.filter((item) => keptIds.has(item.id));
}
