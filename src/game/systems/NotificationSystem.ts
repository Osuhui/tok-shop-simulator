import type { Notification } from '../types';

export const NOTIFICATION_LIMIT = 50;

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
