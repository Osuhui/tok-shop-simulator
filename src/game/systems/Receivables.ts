import type { GameState } from '../types';
import { round2 } from '../engine/cash';

export function summarizeReceivables(state: Pick<GameState, 'orders' | 'player'>) {
  const orders = state.orders.filter(
    (order) =>
      !order.paid &&
      (order.status === 'shipped' || order.status === 'inTransit' || order.status === 'delivered'),
  );
  const paymentDays = orders.map((order) => order.expectedPaymentDay);
  const earliestPaymentDay = paymentDays.length > 0 ? Math.min(...paymentDays) : null;
  const latestPaymentDay = paymentDays.length > 0 ? Math.max(...paymentDays) : null;

  return {
    count: orders.length,
    totalAmount: round2(orders.reduce((sum, order) => sum + order.totalAmount, 0)),
    earliestPaymentDay,
    latestPaymentDay,
    daysUntilEarliest:
      earliestPaymentDay === null ? null : Math.max(0, earliestPaymentDay - state.player.day),
  };
}
