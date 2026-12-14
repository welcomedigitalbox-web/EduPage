'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

const FIELD =
  'w-full rounded-lg border border-edge bg-ink p-2 text-sm outline-none focus:border-brand';

export interface OrderLine {
  barcode: string | null; product_id: string | null; variant_id: string | null;
  description: string; unit_price: number; qty: number;
}
export interface ReturnRow {
  id: string; rma_no: number; reason: string; note: string | null;
  restock: boolean; restocked_at: string | null; status: string;
  created_by_name: string | null; created_at: string;
  msgr_order_return_items?: { description: string; qty: number; line_total: number }[];
}
export interface RefundRow {
  id: string; req_no: number; amount: number; reason: string; status: string;
  note: string | null; requested_by_name: string | null; requested_at: string;
  decided_by_name: string | null; payout_name: string | null;
  payout_phone: string | null; payout_account: string | null;
  msgr_payment_channels?: { name: string } | null;
}
export interface ReturnLabels {
  title: string; newReturn: string; newRefund: string;
  reason: string; reasons: Record<string, string>;
  restock: string; restockHint: string;
  qty: string; value: string; note: string; notePh: string;
  payout: string; payoutName: string; payoutPhone: string; payoutAccount: string;
  channel: string; pickChannel: string;
  amount: string; save: string; saving: string; cancel: string;
  failed: string; none: string; noneRefund: string;
  alsoRefund: string; alsoRefundHint: string;
  statuses: Record<string, string>;
  restocked: string; restockNow: string;
  requested: string; rejected: string; reject: string; rejectAsk: string;
}

const REASONS = ['damaged', 'wrong_item', 'not_wanted', 'other'];

/**
 * Goods coming back and money going out, kept apart. Staff record what came
 * back and ask for the refund; nobody here pays it — finance does, and paying
 * it is a receipt on the order, which is what moves the balance.
 */
export function ReturnPanel({
  orderId, lines, returns, refunds, channels, isManager, defaultName, defaultPhone, labels,
}: {
  orderId: string;
  lines: OrderLine[];
  returns: ReturnRow[];
  refunds: RefundRow[];
  channels: { id: string; name: string }[];
  isManager: boolean;
  defaultName?: string | null;
  defaultPhone?: string | null;
  labels: ReturnLabels;
}) {
  const router = useRouter();
  const [mode, setMode] = useState<'' | 'return' | 'refund'>('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const [qty, setQty] = useState<number[]>(lines.map(() => 0));
  const [f, setF] = useState({
    reason: 'damaged', note: '', restock: true, refund: true,
    amount: 0,
    payout_channel_id: '', payout_name: defaultName ?? '',
    payout_phone: defaultPhone ?? '', payout_account: '',
  });

  const fmt = (n: number) => Number(n || 0).toLocaleString();
  const value = lines.reduce((s, l, i) => s + Number(l.unit_price) * (qty[i] || 0), 0);

  async function post(url: string, body: Record<string, unknown>) {
    setBusy(true); setErr(null);
    const res = await fetch(url, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    const j = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) { setErr(`${labels.failed}: ${j.error ?? res.status}`); return false; }
    setMode(''); setQty(lines.map(() => 0));
    router.refresh();
    return true;
  }

  const payout = (
    <div className="grid gap-2 sm:grid-cols-2">
      <label className="block">
        <span className="mb-1 block text-[11px] text-muted">{labels.channel}</span>
        <select className={FIELD} value={f.payout_channel_id}
          onChange={(e) => setF({ ...f, payout_channel_id: e.target.value })}>
          <option value="">{labels.pickChannel}</option>
          {channels.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </label>
      <label className="block">
        <span className="mb-1 block text-[11px] text-muted">{labels.payoutName}</span>
        <input className={FIELD} value={f.payout_name}
          onChange={(e) => setF({ ...f, payout_name: e.target.value })} />
      </label>
      <label className="block">
        <span className="mb-1 block text-[11px] text-muted">{labels.payoutPhone}</span>
        <input className={FIELD} value={f.payout_phone}
          onChange={(e) => setF({ ...f, payout_phone: e.target.value })} />
      </label>
      <label className="block">
        <span className="mb-1 block text-[11px] text-muted">{labels.payoutAccount}</span>
        <input className={FIELD} value={f.payout_account}
          onChange={(e) => setF({ ...f, payout_account: e.target.value })} />
      </label>
    </div>
  );

  return (
    <div className="card space-y-3 p-4 print:hidden">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="label">{labels.title}</div>
        {!mode && (
          <div className="flex flex-wrap gap-2">
            <button className="btn text-sm" onClick={() => setMode('return')}>{labels.newReturn}</button>
            <button className="btn text-sm" onClick={() => setMode('refund')}>{labels.newRefund}</button>
          </div>
        )}
      </div>

      {returns.length > 0 && (
        <ul className="divide-y divide-edge rounded-lg border border-edge text-sm">
          {returns.map((r) => (
            <li key={r.id} className="space-y-0.5 p-2">
              <div className="flex flex-wrap items-baseline gap-2">
                <span className="font-medium">RMA-{String(r.rma_no).padStart(5, '0')}</span>
                <span className="text-[11px] text-muted">
                  {labels.reasons[r.reason] ?? r.reason}
                  {r.restock ? ` · ${r.restocked_at ? labels.restocked : labels.restock}` : ''}
                  {' · '}{r.created_by_name ?? '—'}
                  {' · '}{new Date(r.created_at).toLocaleString()}
                </span>
              </div>
              <div className="flex flex-wrap items-baseline gap-2 text-[11px] text-muted">
                <span>
                  {(r.msgr_order_return_items ?? [])
                    .map((i) => `${i.description} × ${i.qty}`).join(' · ') || '—'}
                </span>
                {r.restock && !r.restocked_at && (
                  <button className="btn text-[11px]" disabled={busy}
                    onClick={() => post('/api/online-orders/returns', { restock_id: r.id })}>
                    {labels.restockNow}
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      {refunds.length > 0 ? (
        <ul className="divide-y divide-edge rounded-lg border border-edge text-sm">
          {refunds.map((r) => (
            <li key={r.id} className="flex flex-wrap items-baseline gap-2 p-2">
              <span className="font-medium">RF-{String(r.req_no).padStart(5, '0')}</span>
              <span className="tabular-nums">{fmt(r.amount)}</span>
              <span className={`rounded border px-1.5 py-0.5 text-[11px] ${
                r.status === 'paid' ? 'border-good text-good'
                  : r.status === 'rejected' ? 'border-bad text-bad'
                  : 'border-warn text-warn'}`}>
                {labels.statuses[r.status] ?? r.status}
              </span>
              <span className="text-[11px] text-muted">
                {[labels.reasons[r.reason] ?? r.reason,
                  r.msgr_payment_channels?.name, r.payout_name, r.payout_phone,
                  r.requested_by_name,
                  new Date(r.requested_at).toLocaleString()].filter(Boolean).join(' · ')}
              </span>
              {isManager && r.status === 'pending' && (
                <button className="ml-auto btn text-[11px] text-bad" disabled={busy}
                  onClick={() => {
                    const note = window.prompt(labels.rejectAsk);
                    if (note === null) return;
                    post('/api/online-orders/refunds', { reject_id: r.id, decision_note: note });
                  }}>{labels.reject}</button>
              )}
            </li>
          ))}
        </ul>
      ) : (
        !returns.length && <p className="text-xs text-muted">{labels.none}</p>
      )}

      {mode === 'return' && (
        <div className="space-y-3 rounded-lg border border-edge p-3">
          <ul className="space-y-2">
            {lines.map((l, i) => (
              <li key={i} className="flex items-center gap-2 text-sm">
                <span className="min-w-0 flex-1 truncate">{l.description}</span>
                <span className="text-[11px] text-muted tabular-nums">
                  {fmt(l.unit_price)} × {l.qty}
                </span>
                <input type="number" min={0} max={l.qty}
                  className="w-20 rounded-lg border border-edge bg-ink p-2 text-sm outline-none focus:border-brand"
                  value={qty[i]}
                  onChange={(e) => setQty(qty.map((q, j) =>
                    j === i ? Math.max(0, Math.min(Number(l.qty), Number(e.target.value))) : q))} />
              </li>
            ))}
          </ul>

          <div className="flex items-baseline justify-between text-sm">
            <span className="text-muted">{labels.value}</span>
            <span className="tabular-nums">{fmt(value)} MMK</span>
          </div>

          <div className="grid gap-2 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1 block text-[11px] text-muted">{labels.reason}</span>
              <select className={FIELD} value={f.reason}
                onChange={(e) => setF({ ...f, reason: e.target.value })}>
                {REASONS.map((r) => (
                  <option key={r} value={r}>{labels.reasons[r] ?? r}</option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] text-muted">{labels.note}</span>
              <input className={FIELD} placeholder={labels.notePh} value={f.note}
                onChange={(e) => setF({ ...f, note: e.target.value })} />
            </label>
          </div>

          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-1" checked={f.restock}
              onChange={(e) => setF({ ...f, restock: e.target.checked })} />
            <span>{labels.restock}
              <span className="block text-[11px] text-muted">{labels.restockHint}</span>
            </span>
          </label>

          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-1" checked={f.refund}
              onChange={(e) => setF({ ...f, refund: e.target.checked })} />
            <span>{labels.alsoRefund}
              <span className="block text-[11px] text-muted">{labels.alsoRefundHint}</span>
            </span>
          </label>

          {f.refund && payout}

          {err && <p className="text-xs text-bad">{err}</p>}
          <div className="flex gap-2">
            <button className="btn-primary text-sm" disabled={busy || value <= 0}
              onClick={() => post('/api/online-orders/returns', {
                order_id: orderId,
                reason: f.reason, note: f.note, restock: f.restock, refund: f.refund,
                payout_channel_id: f.payout_channel_id,
                payout_name: f.payout_name, payout_phone: f.payout_phone,
                payout_account: f.payout_account,
                lines: lines.map((l, i) => ({ ...l, qty: qty[i] })).filter((l) => l.qty > 0),
              })}>{busy ? labels.saving : labels.save}</button>
            <button className="btn text-sm" onClick={() => setMode('')}>{labels.cancel}</button>
          </div>
        </div>
      )}

      {mode === 'refund' && (
        <div className="space-y-3 rounded-lg border border-edge p-3">
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1 block text-[11px] text-muted">{labels.amount}</span>
              <input type="number" className={FIELD} value={f.amount}
                onChange={(e) => setF({ ...f, amount: Number(e.target.value) })} />
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] text-muted">{labels.note}</span>
              <input className={FIELD} placeholder={labels.notePh} value={f.note}
                onChange={(e) => setF({ ...f, note: e.target.value })} />
            </label>
          </div>
          {payout}
          {err && <p className="text-xs text-bad">{err}</p>}
          <div className="flex gap-2">
            <button className="btn-primary text-sm" disabled={busy || f.amount <= 0}
              onClick={() => post('/api/online-orders/refunds', {
                order_id: orderId, amount: f.amount, reason: 'other', note: f.note,
                payout_channel_id: f.payout_channel_id,
                payout_name: f.payout_name, payout_phone: f.payout_phone,
                payout_account: f.payout_account,
              })}>{busy ? labels.saving : labels.save}</button>
            <button className="btn text-sm" onClick={() => setMode('')}>{labels.cancel}</button>
          </div>
        </div>
      )}
    </div>
  );
}
