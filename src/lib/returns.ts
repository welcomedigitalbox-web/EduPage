import { admin } from './supabase';
import { myWarehouse } from './orders';

export interface ReturnLine {
  barcode?: string | null;
  product_id?: string | null;
  variant_id?: string | null;
  description: string;
  unit_price: number;
  qty: number;
}

export interface ReturnInput {
  order_id: string;
  reason: string;
  note?: string | null;
  restock?: boolean;
  lines: ReturnLine[];
  /** Raise a refund request for the returned value. An exchange does not. */
  refund?: boolean;
  payout_channel_id?: string | null;
  payout_name?: string | null;
  payout_phone?: string | null;
  payout_account?: string | null;
}

export interface RefundInput {
  order_id: string;
  amount: number;
  reason: string;
  note?: string | null;
  return_id?: string | null;
  payout_channel_id?: string | null;
  payout_name?: string | null;
  payout_phone?: string | null;
  payout_account?: string | null;
}

type Actor = { id?: string | null; name?: string | null };

/** The money a set of returned lines is worth, at the price actually charged. */
export function returnValue(lines: ReturnLine[]): number {
  return lines.reduce(
    (s, l) => s + Number(l.unit_price || 0) * Number(l.qty || 0), 0,
  );
}

export async function createRefundRequest(input: RefundInput, actor: Actor) {
  const amount = Number(input.amount || 0);
  if (!input.order_id || !(amount > 0)) throw new Error('an amount above zero is required');

  const { data, error } = await admin().from('msgr_refund_requests').insert({
    order_id: input.order_id,
    return_id: input.return_id ?? null,
    amount,
    reason: input.reason || 'other',
    note: input.note?.trim() || null,
    payout_channel_id: input.payout_channel_id || null,
    payout_name: input.payout_name?.trim() || null,
    payout_phone: input.payout_phone?.trim() || null,
    payout_account: input.payout_account?.trim() || null,
    requested_by: actor.id ?? null,
    requested_by_name: actor.name ?? null,
  }).select('id,req_no').single();
  if (error) throw new Error(error.message);
  return data;
}

export async function createReturn(input: ReturnInput, actor: Actor) {
  const db = admin();
  const lines = (input.lines ?? [])
    .filter((l) => l.description?.trim() && Number(l.qty) > 0);
  if (!lines.length) throw new Error('a return needs at least one line');

  const { data: rt, error } = await db.from('msgr_order_returns').insert({
    order_id: input.order_id,
    reason: input.reason || 'other',
    note: input.note?.trim() || null,
    restock: !!input.restock,
    created_by: actor.id ?? null,
    created_by_name: actor.name ?? null,
  }).select('id,rma_no').single();
  if (error) throw new Error(error.message);

  const { error: lineErr } = await db.from('msgr_order_return_items').insert(
    lines.map((l) => ({
      return_id: rt.id,
      barcode: l.barcode?.trim() || null,
      product_id: l.product_id || null,
      variant_id: l.variant_id || null,
      description: l.description.trim(),
      unit_price: Number(l.unit_price || 0),
      qty: Number(l.qty || 0),
      line_total: Number(l.unit_price || 0) * Number(l.qty || 0),
    })),
  );
  if (lineErr) {
    // A return with no lines tells nobody what came back.
    await db.from('msgr_order_returns').delete().eq('id', rt.id);
    throw new Error(lineErr.message);
  }

  let refund: { id: string; req_no: number } | null = null;
  if (input.refund !== false) {
    refund = await createRefundRequest({
      order_id: input.order_id,
      amount: returnValue(lines),
      reason: 'return',
      note: input.note ?? null,
      return_id: rt.id as string,
      payout_channel_id: input.payout_channel_id,
      payout_name: input.payout_name,
      payout_phone: input.payout_phone,
      payout_account: input.payout_account,
    }, actor) as { id: string; req_no: number };
  }

  // Goods fit to sell go back on the shelf now, through the one function that
  // also writes the POS's own adjustment record.
  let restock: unknown = null;
  if (input.restock) {
    const { data, error } = await db.rpc('msgr_restock_return', { p_return: rt.id });
    restock = error ? { ok: false, error: error.message } : data;
  }

  // The order's own history, where staff look first.
  await db.from('msgr_order_events').insert({
    order_id: input.order_id,
    track: 'return',
    from_state: null,
    to_state: String(rt.rma_no),
    actor_id: actor.id ?? null,
    actor_name: actor.name ?? null,
  });

  return { return_id: rt.id as string, rma_no: rt.rma_no as number, refund, restock };
}

/** Put a return's goods back on the shelf. Safe to call twice: the function
 *  refuses once restocked_at is set. */
export async function restockReturn(returnId: string) {
  const { data, error } = await admin().rpc('msgr_restock_return', { p_return: returnId });
  if (error) throw new Error(error.message);
  return data;
}

export async function orderReturns(orderId: string) {
  const { data } = await admin()
    .from('msgr_order_returns')
    .select('id,rma_no,reason,note,restock,restocked_at,status,created_by_name,created_at,'
          + 'msgr_order_return_items(description,qty,unit_price,line_total)')
    .eq('order_id', orderId).order('created_at', { ascending: false });
  return data ?? [];
}

export async function orderRefunds(orderId: string) {
  const { data } = await admin()
    .from('msgr_refund_requests')
    .select('id,req_no,amount,reason,note,status,requested_by_name,requested_at,'
          + 'decided_by_name,decided_at,decision_note,payout_name,payout_phone,'
          + 'payout_account,msgr_payment_channels(name)')
    .eq('order_id', orderId).order('requested_at', { ascending: false });
  return data ?? [];
}

/** The finance queue. Defaults to what is still owed. */
export async function refundQueue(status: string[] = ['pending']) {
  let q = admin().from('v_msgr_refund_queue').select('*')
    .order('requested_at', { ascending: false }).limit(300);
  if (status.length === 1) q = q.eq('status', status[0]);
  else if (status.length > 1) q = q.in('status', status);
  const { data } = await q;
  const rows = data ?? [];
  // An online cashier only sees refunds on orders that ship from their own warehouse.
  const mine = await myWarehouse();
  if (!mine || rows.length === 0) return rows;
  const ids = Array.from(new Set(rows.map((r) => r.order_id as string)));
  const { data: os } = await admin().from('msgr_orders').select('id')
    .in('id', ids).eq('source_store_id', mine);
  const ok = new Set((os ?? []).map((o) => o.id as string));
  return rows.filter((r) => ok.has(r.order_id as string));
}
