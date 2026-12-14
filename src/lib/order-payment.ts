/** Paid, part-paid, unpaid — or overpaid, which is what an edited price leaves
 *  behind. Always read off the money, never set by hand. */
export type PaymentState = 'unpaid' | 'partial' | 'paid' | 'overpaid';

export function paymentState(grandTotal: number, received: number): PaymentState {
  const total = Number(grandTotal || 0);
  const got = Number(received || 0);
  // A rounding-sized difference either way is not news.
  if (got > total + 0.5 && got > 0) return 'overpaid';
  // A rounding-sized shortfall is not an unpaid order.
  if (got >= total - 0.5 && total > 0) return 'paid';
  return got > 0 ? 'partial' : 'unpaid';
}

/** The two-track workflow still wants a payment state; this keeps the rail and
 *  the money from ever disagreeing. Overpaid is settled as far as the rail is
 *  concerned — the excess is a credit, not an unfinished payment. */
export function paymentTrackFor(state: PaymentState): 'pending' | 'processing' | 'done' {
  return state === 'paid' || state === 'overpaid' ? 'done'
    : state === 'partial' ? 'processing' : 'pending';
}

export function balanceDue(grandTotal: number, received: number): number {
  return Math.max(0, Number(grandTotal || 0) - Number(received || 0));
}

/**
 * What the order actually claims. A cancelled order claims nothing — whatever
 * was received on it is money held for a customer who is getting no goods, so
 * it reads as credit to return rather than as a paid order.
 */
export function obligation(grandTotal: number, cancelled?: boolean): number {
  return cancelled ? 0 : Number(grandTotal || 0);
}

/** Money held that this order no longer accounts for. Lower the price on a
 *  settled order and this is what is left over: refund it, or carry it to the
 *  customer's next order. */
export function creditBalance(grandTotal: number, received: number): number {
  return Math.max(0, Number(received || 0) - Number(grandTotal || 0));
}
