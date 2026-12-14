import Link from 'next/link';
import { ctx } from '@/lib/server-ctx';
import { refundQueue } from '@/lib/returns';

export const dynamic = 'force-dynamic';

/** The refund queue. This app raises requests and shows where each one stands;
 *  the finance app pays them, and paying one writes the negative receipt that
 *  moves the order's balance. */
export default async function RefundsPage({
  searchParams,
}: { searchParams: Promise<{ status?: string }> }) {
  const { t } = await ctx();
  const sp = await searchParams;
  const status = sp.status ?? 'pending';
  const rows = await refundQueue(status === 'all' ? ['pending', 'paid', 'rejected'] : [status]);
  const total = rows.reduce((s, r) => s + Number(r.amount ?? 0), 0);
  const money = (n: unknown) => Number(n ?? 0).toLocaleString();

  const tabs = [
    ['pending', t('rt_st_pending')],
    ['paid', t('rt_st_paid')],
    ['rejected', t('rt_st_rejected')],
    ['all', t('ib_all')],
  ] as const;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h1 className="text-xl font-semibold">{t('rf_title')}</h1>
          <p className="text-sm text-muted">{t('rf_sub')}</p>
        </div>
        <div className="text-right">
          <div className="text-xs text-muted">{t('rf_total')}</div>
          <div className="text-lg tabular-nums">{money(total)} MMK</div>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {tabs.map(([k, label]) => (
          <Link key={k} href={`/orders/refunds?status=${k}`}
            className={`btn text-sm ${status === k ? 'border-brand text-brand' : ''}`}>
            {label}
          </Link>
        ))}
      </div>

      <div className="card overflow-x-auto">
        <table className="w-full min-w-[52rem] text-sm">
          <thead className="text-muted">
            <tr className="border-b border-edge">
              <th className="p-3 text-left font-normal">{t('rf_ref')}</th>
              <th className="p-3 text-left font-normal">{t('or2_ref')}</th>
              <th className="p-3 text-left font-normal">{t('or2_customer')}</th>
              <th className="p-3 text-left font-normal">{t('rt_reason')}</th>
              <th className="p-3 text-left font-normal">{t('rt_payout_name')}</th>
              <th className="p-3 text-left font-normal">{t('or2_status')}</th>
              <th className="p-3 text-right font-normal">{t('rt_amount')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.request_id as string} className="border-b border-edge/50 last:border-0">
                <td className="p-3">{r.request_ref as string}</td>
                <td className="p-3">
                  <Link href={`/orders/${r.order_id}`} className="hover:text-brand">
                    {r.order_ref as string}
                  </Link>
                  {r.return_ref ? (
                    <div className="text-[11px] text-muted">{r.return_ref as string}</div>
                  ) : null}
                </td>
                <td className="p-3">
                  {r.customer_name as string}
                  <div className="text-[11px] text-muted">{(r.phone as string) ?? '—'}</div>
                </td>
                <td className="p-3 text-xs text-muted">
                  {t(`rt_r_${r.reason}`)}
                  {r.note ? <div>{r.note as string}</div> : null}
                </td>
                <td className="p-3 text-xs">
                  {[r.payout_channel, r.payout_name, r.payout_phone, r.payout_account]
                    .filter(Boolean).join(' · ') || '—'}
                </td>
                <td className="p-3">
                  <span className={`rounded border px-1.5 py-0.5 text-[11px] ${
                    r.status === 'paid' ? 'border-good text-good'
                      : r.status === 'rejected' ? 'border-bad text-bad'
                      : 'border-warn text-warn'}`}>
                    {t(`rt_st_${r.status}`)}
                  </span>
                  <div className="text-[11px] text-muted">
                    {(r.requested_by_name as string) ?? '—'}
                  </div>
                </td>
                <td className="p-3 text-right tabular-nums">{money(r.amount)}</td>
              </tr>
            ))}
            {!rows.length && (
              <tr><td colSpan={7} className="p-8 text-center text-muted">{t('rt_none')}</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
