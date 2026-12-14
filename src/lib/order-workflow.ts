import type { Role } from './session';

/** Both tracks move in one direction only. An agent may take the next step;
 *  undoing one is a manager's decision, because it usually means money or
 *  stock moved in the real world and has to move back. */
export const TRACK = ['pending', 'processing', 'done'] as const;
export type TrackState = (typeof TRACK)[number];
export type TrackName = 'payment' | 'delivery';

export function stepIndex(s: string): number {
  const i = TRACK.indexOf(s as TrackState);
  return i < 0 ? 0 : i;
}

export function canSetTrack(role: Role, from: string, to: string): boolean {
  if (!TRACK.includes(to as TrackState)) return false;
  if (role === 'manager') return true;
  return stepIndex(to) === stepIndex(from) + 1;
}

/** An order whose money is in is not the agents' to remove any more. */
export function canDelete(role: Role, o: { payment_status?: string | null }): boolean {
  return role === 'manager' && (o.payment_status ?? 'pending') !== 'done';
}

/**
 * Money does not close an order to edits — a paid order still needs its
 * address fixed and its items swapped. What closes it is the parcel being in
 * the customer's hands; after that a change is a refund, not an edit.
 */
export function canEdit(
  role: Role, o: { payment_status?: string | null; delivery_status?: string | null }
): boolean {
  return role === 'manager' || (o.delivery_status ?? 'pending') !== 'done';
}

/** Calling off an order is ordinary work for whoever is on the phone to the
 *  customer, paid or not — the money does not vanish with it: a cancelled
 *  order owes nothing, so what was received becomes a credit the customer is
 *  owed, and the refund is requested from the order itself. */
export function canCancel(_role: Role, _o?: { payment_status?: string | null }): boolean {
  return true;
}

/** Goods already on their way are not cancelled, they come back as a return. */
export function cancellable(o: { delivery_status?: string | null }): boolean {
  return (o.delivery_status ?? 'pending') === 'pending';
}

/** The reports still read one `status` column, so it is derived from the two
 *  tracks rather than kept by hand — two people editing two fields can never
 *  leave them disagreeing. Cancelled is set by a manager and stays put. */
export function deriveStatus(
  payment: string, delivery: string, current?: string | null
): string {
  if (current === 'cancelled') return 'cancelled';
  if (delivery === 'done') return 'delivered';
  if (delivery === 'processing') return 'shipped';
  if (payment === 'done') return 'confirmed';
  if (payment === 'processing') return 'confirmed';
  return 'pending';
}
