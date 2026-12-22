'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

const INPUT =
  'w-full rounded-lg border border-edge bg-ink p-2 text-sm outline-none focus:border-brand';

export interface ShopRow {
  id: string; name: string; region: string | null; address: string | null;
  phone: string | null; receipt_name: string | null; receipt_footer: string | null;
  is_active: boolean;
}

export interface ShopLabels {
  title: string; sub: string;
  namePh: string; regionPh: string; addressPh: string; phonePh: string;
  receiptNamePh: string; receiptFooterPh: string;
  add: string; save: string; cancel: string; edit: string; del: string;
  enable: string; disable: string; disabled: string; empty: string; inUse: string;
}

const BLANK = {
  name: '', region: '', address: '', phone: '', receipt_name: '', receipt_footer: '',
};

/**
 * The branches orders ship from. Each one carries the address and phone that
 * go on its own receipts — a Mandalay customer should not be reading a Yangon
 * address off the slip in the box.
 */
export function Shops({ rows, labels }: { rows: ShopRow[]; labels: ShopLabels }) {
  const router = useRouter();
  const [draft, setDraft] = useState(BLANK);
  const [editing, setEditing] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function post(body: Record<string, unknown>) {
    setBusy(true);
    const res = await fetch('/api/shops', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    const j = await res.json().catch(() => ({}));
    setBusy(false);
    setMsg(j.deactivated ? labels.inUse : null);
    router.refresh();
  }

  const fields = (
    <div className="grid gap-2 sm:grid-cols-2">
      <input className={INPUT} placeholder={labels.namePh} value={draft.name}
        onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
      <input className={INPUT} placeholder={labels.regionPh} value={draft.region}
        onChange={(e) => setDraft({ ...draft, region: e.target.value })} />
      <input className={INPUT} placeholder={labels.phonePh} value={draft.phone}
        onChange={(e) => setDraft({ ...draft, phone: e.target.value })} />
      <input className={INPUT} placeholder={labels.receiptNamePh} value={draft.receipt_name}
        onChange={(e) => setDraft({ ...draft, receipt_name: e.target.value })} />
      <textarea className={`${INPUT} sm:col-span-2`} rows={2} placeholder={labels.addressPh}
        value={draft.address}
        onChange={(e) => setDraft({ ...draft, address: e.target.value })} />
      <textarea className={`${INPUT} sm:col-span-2`} rows={2}
        placeholder={labels.receiptFooterPh} value={draft.receipt_footer}
        onChange={(e) => setDraft({ ...draft, receipt_footer: e.target.value })} />
    </div>
  );

  return (
    <div className="card space-y-3 p-4">
      <div>
        <div className="label">{labels.title}</div>
        <p className="mt-1 text-xs text-muted">{labels.sub}</p>
      </div>

      {!editing && (
        <div className="space-y-2">
          {fields}
          <button className="btn-primary text-sm" disabled={busy || !draft.name.trim()}
            onClick={async () => { await post(draft); setDraft(BLANK); }}>
            {labels.add}
          </button>
        </div>
      )}

      <ul className="divide-y divide-edge rounded-lg border border-edge">
        {rows.map((s) => (
          <li key={s.id} className="space-y-2 p-2 text-sm">
            {editing === s.id ? (
              <div className="space-y-2">
                {fields}
                <div className="flex gap-2">
                  <button className="btn-primary text-sm" disabled={busy}
                    onClick={async () => {
                      await post({ id: s.id, ...draft });
                      setEditing(null); setDraft(BLANK);
                    }}>{labels.save}</button>
                  <button className="btn text-sm"
                    onClick={() => { setEditing(null); setDraft(BLANK); }}>
                    {labels.cancel}
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className={s.is_active ? '' : 'text-muted line-through'}>
                    {s.name}
                    {s.region ? <span className="ml-2 text-[11px] text-muted">{s.region}</span> : null}
                    {!s.is_active && <span className="ml-2 text-[11px]">{labels.disabled}</span>}
                  </div>
                  <div className="text-[11px] text-muted">
                    {[s.phone, s.address].filter(Boolean).join(' · ') || '—'}
                  </div>
                </div>
                <div className="flex shrink-0 gap-2">
                  <button className="btn text-xs" onClick={() => {
                    setEditing(s.id);
                    setDraft({
                      name: s.name, region: s.region ?? '', address: s.address ?? '',
                      phone: s.phone ?? '', receipt_name: s.receipt_name ?? '',
                      receipt_footer: s.receipt_footer ?? '',
                    });
                  }}>{labels.edit}</button>
                  <button className="btn text-xs" disabled={busy}
                    onClick={() => post({ id: s.id, is_active: !s.is_active })}>
                    {s.is_active ? labels.disable : labels.enable}
                  </button>
                  <button className="btn text-xs text-bad" disabled={busy}
                    onClick={() => post({ delete_id: s.id })}>{labels.del}</button>
                </div>
              </div>
            )}
          </li>
        ))}
        {!rows.length && <li className="p-3 text-sm text-muted">{labels.empty}</li>}
      </ul>

      {msg && <p className="text-xs text-muted">{msg}</p>}
    </div>
  );
}
