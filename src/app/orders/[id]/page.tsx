import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  orderDetail, shops, paymentChannels, salesPeople, orderChannels, orderPayments,
} from '@/lib/orders';
import { OrderPayments } from '@/components/OrderPayments';
import { ReturnPanel } from '@/components/ReturnPanel';
import { orderReturns, orderRefunds } from '@/lib/returns';
import { ctx } from '@/lib/server-ctx';
import { OrderForm } from '@/components/OrderForm';
import { orderFormLabels } from '@/lib/order-labels';
import { OrderWorkflow } from '@/components/OrderWorkflow';
import { canEdit } from '@/lib/order-workflow';
import { admin } from '@/lib/supabase';
import { getSettings } from '@/lib/crm';

export const dynamic = 'force-dynamic';

export default async function OrderPage({
  params, searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ edit?: string }>;
}) {
  const { t, lang, session } = await ctx();
  const { id } = await params;
  const { edit } = await searchParams;
  const data = await orderDetail(id);
  if (!data) notFound();
  const { order, items } = data;
  const fmtN = (n: unknown) => Number(n ?? 0).toLocaleString();
  const discNote = (i: Record<string, unknown>) =>
    i.disc_type === 'foc' ? 'FOC'
    : i.disc_type === 'percent' ? `−${Number(i.disc_value)}% line discount`
    : i.disc_type === 'amount' ? `−${fmtN(i.disc_value)} MMK line discount` : '';
  const hasLineDisc = items.some((i) => i.disc_type && i.disc_type !== 'none');
  const [list, channels, sellers, srcChannels] = await Promise.all([
    shops(), paymentChannels(), salesPeople(), orderChannels(),
  ]);

  const ref = `EBH-${String(order.order_no).padStart(5, '0')}`;
  const fmt = (n: unknown) => Number(n ?? 0).toLocaleString();

  if (edit && !canEdit(session?.role ?? 'agent', {
    payment_status: order.payment_status as string,
    delivery_status: order.delivery_status as string,
  })) {
    return (
      <div className="card p-6 text-center text-sm text-muted">
        {t('or2_no_permission')}
        <div className="mt-3">
          <Link className="btn" href={`/orders/${id}`}>{t('or2_back')}</Link>
        </div>
      </div>
    );
  }

  if (edit) {
    return (
      <div className="space-y-4">
        <div>
          <Link href={`/orders/${id}`} className="text-xs text-muted hover:text-brand">{t('or2_back')}</Link>
          <h1 className="mt-1 text-xl font-semibold">{ref}</h1>
        </div>
        <OrderForm
          shops={list as { id: string; name: string; region: string | null }[]}
          channels={channels as { id: string; name: string; kind: string }[]}
          sellers={sellers as { id: string; name: string }[]}
          srcChannels={srcChannels as { id: string; name: string }[]}
          orderId={id}
          contactId={order.contact_id as string | null}
          conversationId={order.conversation_id as string | null}
          initial={{
            customer_name: order.customer_name as string,
            phone: (order.phone as string) ?? '',
            city: (order.city as string) ?? '',
            delivery_address: (order.delivery_address as string) ?? '',
            shop_id: (order.shop_id as string) ?? '',
            order_date: order.order_date as string,
            delivery_method: (order.delivery_method as string) ?? '',
            payment_method: order.payment_method as string,
            payment_channel_id: (order.payment_channel_id as string) ?? '',
            payment_ref: (order.payment_ref as string) ?? '',
            payment_slips: (order.payment_slips as string[]) ?? [],
            sales_person_id: (order.sales_person_id as string) ?? '',
            order_channel_id: (order.order_channel_id as string) ?? '',
            sale_type: (order.sale_type as string) ?? 'retail',
            discount_type: (order.discount_type as string) ?? 'amount',
            discount_value: Number(order.discount_value ?? order.discount ?? 0),
            advance_payment: Number(order.advance_payment),
            delivery_fee: Number(order.delivery_fee),
            discount: Number(order.discount),
            status: order.status as string,
            note: (order.note as string) ?? '',
            items: items.map((i) => ({
              barcode: (i.barcode as string) ?? '',
              description: i.description as string,
              unit_price: Number(i.unit_price),
              qty: Number(i.qty),
              // Without these an edit would lose the product behind the line
              // and the order would stop moving stock.
              product_id: (i.product_id as string) ?? null,
              variant_id: (i.variant_id as string) ?? null,
              off_catalog: !!i.off_catalog,
              disc_type: (i.disc_type as string) ?? 'none',
              disc_value: Number(i.disc_value ?? 0),
            })),
          }}
          labels={orderFormLabels(t)}
        />
      </div>
    );
  }

  const role = session?.role ?? 'agent';
  const paymentStatus = (order.payment_status as string) ?? 'pending';
  const deliveryStatus = (order.delivery_status as string) ?? 'pending';
  const settings = await getSettings();
  const payments = await orderPayments(id);
  const [returns, refunds] = await Promise.all([orderReturns(id), orderRefunds(id)]);
  const { data: history } = await admin()
    .from('msgr_order_events')
    .select('id,track,from_state,to_state,actor_name,created_at')
    .eq('order_id', id).order('created_at', { ascending: false }).limit(20);

  const shop = (order.msgr_shops as { name?: string; region?: string } | null);
  const channel = (order.msgr_payment_channels as { name?: string } | null)?.name;
  const advance = Number(order.advance_payment ?? 0);
  const balance = Number(order.grand_total ?? 0) - advance;
  const dateStr = new Date(`${order.order_date}T00:00:00`)
    .toLocaleDateString(lang === 'en' ? 'en-GB' : 'my-MM-u-nu-latn');

  // The same four cards, flattened for Viber. Anything that is empty on screen
  // is left out here too, so the message stays short enough to read on a phone.
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link href="/orders" className="text-xs text-muted hover:text-brand print:hidden">
            {t('or2_back')}
          </Link>
          <h1 className="mt-1 text-xl font-semibold">{ref}</h1>
          <p className="text-sm text-muted">{t(`os_${order.status}`)} · {dateStr}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link className="btn print:hidden" href={`/orders/${id}/receipt`}>
            {t('rc_open')}
          </Link>
          <Link className="btn print:hidden" href={`/orders/${id}/card`}>
            {t('or2_card_page')}
          </Link>
          {order.conversation_id ? (
            <Link className="btn print:hidden" href={`/inbox/${order.conversation_id}`}>
              {t('or2_open_chat')}
            </Link>
          ) : null}
          {canEdit(role, { payment_status: paymentStatus, delivery_status: deliveryStatus }) && (
            <Link className="btn-primary print:hidden" href={`/orders/${id}?edit=1`}>
              {t('or2_edit')}
            </Link>
          )}
        </div>
      </div>

      <OrderPayments
        orderId={id}
        grandTotal={Number(order.grand_total ?? 0)}
        received={Number(order.amount_received ?? 0)}
        rows={payments as never}
        channels={channels as { id: string; name: string }[]}
        isManager={role === 'manager'}
        cancelled={(order.status as string) === 'cancelled'}
        labels={{
          title: t('pay_title'), received: t('pay_received'), due: t('pay_due'),
          paid: t('pay_paid'), partial: t('pay_partial'), unpaid: t('pay_unpaid'),
          add: t('pay_add'), amount: t('pay_amount'), channel: t('or2_channel'),
          pickChannel: t('or2_pick_channel'), ref: t('or2_pay_ref'),
          refPh: t('pay_ref_ph'), date: t('pay_date'), note: t('or2_note'),
          notePh: t('pay_note_ph'), slip: t('or2_slip'), slipAdd: t('or2_slip_add'),
          uploading: t('or2_uploading'), save: t('pay_save'), saving: t('pay_saving'),
          cancel: t('sp_cancel'), del: t('sp_del'), delConfirm: t('pay_del_confirm'),
          none: t('pay_none'), failed: t('or2_failed'), full: t('pay_full'),
          refund: t('pay_refund'), refundAmount: t('pay_refund_amount'),
          overpaid: t('pay_overpaid'), credit: t('pay_credit'),
        }}
      />

      <ReturnPanel
        orderId={id}
        lines={(items as Record<string, unknown>[]).map((i) => ({
          barcode: (i.barcode as string) ?? null,
          product_id: (i.product_id as string) ?? null,
          variant_id: (i.variant_id as string) ?? null,
          description: i.description as string,
          unit_price: Number(i.unit_price ?? 0),
          qty: Number(i.qty ?? 0),
        }))}
        returns={returns as never}
        refunds={refunds as never}
        channels={channels as { id: string; name: string }[]}
        isManager={role === 'manager'}
        defaultName={order.customer_name as string}
        defaultPhone={order.phone as string}
        labels={{
          title: t('rt_title'), newReturn: t('rt_new_return'), newRefund: t('rt_new_refund'),
          reason: t('rt_reason'),
          reasons: {
            damaged: t('rt_r_damaged'), wrong_item: t('rt_r_wrong_item'),
            not_wanted: t('rt_r_not_wanted'), other: t('rt_r_other'),
            return: t('rt_r_return'), cancelled: t('rt_r_cancelled'),
            price_correction: t('rt_r_price_correction'), overpaid: t('rt_r_overpaid'),
          },
          restock: t('rt_restock'), restockHint: t('rt_restock_hint'),
          restocked: t('rt_restocked'), restockNow: t('rt_restock_now'),
          qty: t('rt_qty'), value: t('rt_value'),
          note: t('or2_note'), notePh: t('rt_note_ph'),
          payout: t('rt_payout_name'), payoutName: t('rt_payout_name'),
          payoutPhone: t('rt_payout_phone'), payoutAccount: t('rt_payout_account'),
          channel: t('or2_channel'), pickChannel: t('or2_pick_channel'),
          amount: t('rt_amount'), save: t('rt_save'), saving: t('pay_saving'),
          cancel: t('sp_cancel'), failed: t('or2_failed'),
          none: t('rt_none'), noneRefund: t('rt_none'),
          alsoRefund: t('rt_also_refund'), alsoRefundHint: t('rt_also_refund_hint'),
          statuses: {
            pending: t('rt_st_pending'), paid: t('rt_st_paid'), rejected: t('rt_st_rejected'),
          },
          requested: t('rt_st_pending'), rejected: t('rt_st_rejected'),
          reject: t('rt_reject'), rejectAsk: t('rt_reject_ask'),
        }}
      />

      <OrderWorkflow
        orderId={id}
        role={role}
        payment={paymentStatus}
        delivery={deliveryStatus}
        status={order.status as string}
        labels={{
          payment: t('or2_pay_track'), delivery: t('or2_del_track'),
          states: {
            pending: t('or2_tr_pending'), processing: t('or2_tr_processing'),
            done: t('or2_tr_done'),
          },
          forwardOnly: t('or2_forward_only'), del: t('or2_delete'),
          delConfirm: t('or2_delete_confirm'), delLocked: t('or2_delete_locked'),
          cancel: t('or2_cancel_order'), notAllowed: t('or2_no_permission'),
          paymentDerived: t('or2_pay_derived'),
        }}
      />

      <div className="grid gap-4 lg:grid-cols-2">
        {/* 1 — items */}
        <div className="card lg:col-span-2">
          <div className="label p-3">{t('or2_card_items')}</div>

          {/* A five-column table does not fit a phone, so on small screens each
              line becomes its own block instead of a sideways scroll. */}
          <ul className="divide-y divide-edge/60 sm:hidden">
            {items.map((i) => (
              <li key={i.id as string} className="space-y-1 p-3 text-sm">
                <div className="font-medium">{i.description as string}</div>
                {discNote(i) && <div className="text-[11px] text-ok">{discNote(i)}</div>}
                {i.barcode ? (
                  <div className="text-[11px] text-muted">{i.barcode as string}</div>
                ) : null}
                <div className="flex items-baseline justify-between tabular-nums">
                  <span className="text-xs text-muted">
                    {fmt(i.qty)} × {fmt(i.unit_price)}
                  </span>
                  <span>{fmt(i.line_total)}</span>
                </div>
              </li>
            ))}
            <li className="flex items-baseline justify-between p-3 text-sm">
              <span className="text-muted">{t('or2_subtotal')}</span>
              <span className="tabular-nums">{fmt(order.subtotal)}</span>
            </li>
          </ul>

          <div className="hidden overflow-x-auto sm:block">
          <table className="w-full min-w-[34rem] text-sm">
            <thead className="text-muted">
              <tr className="border-b border-edge">
                <th className="p-3 text-left font-normal">{t('or2_barcode')}</th>
                <th className="p-3 text-left font-normal">{t('or2_desc')}</th>
                <th className="p-3 text-right font-normal">{t('or2_unit_price')}</th>
                <th className="p-3 text-right font-normal">{t('or2_qty')}</th>
                <th className="p-3 text-right font-normal">{t('or2_line_total')}</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {items.map((i) => (
                <tr key={i.id as string} className="border-b border-edge/50 last:border-0">
                  <td className="p-3 text-xs text-muted">{(i.barcode as string) ?? '—'}</td>
                  <td className="p-3">
                    {i.description as string}
                    {discNote(i) && <div className="text-[11px] text-ok">{discNote(i)}</div>}
                  </td>
                  <td className="p-3 text-right">{fmt(i.unit_price)}</td>
                  <td className="p-3 text-right">{fmt(i.qty)}</td>
                  <td className="p-3 text-right">{fmt(i.line_total)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t border-edge">
                <td colSpan={4} className="p-3 text-right text-muted">{t('or2_subtotal')}</td>
                <td className="p-3 text-right tabular-nums">{fmt(order.subtotal)}</td>
              </tr>
            </tfoot>
          </table>
          </div>
        </div>

        {/* 2 — customer */}
        <div className="card space-y-2 p-4 text-sm">
          <div className="label">{t('or2_card_customer')}</div>
          <Row k={t('or2_name')} v={order.customer_name as string} />
          <Row k={t('or2_phone')} v={(order.phone as string) ?? '—'} />
          <Row k={t('or2_city')} v={(order.city as string) ?? '—'} />
          <div className="border-t border-edge pt-2">
            <div className="text-xs text-muted">{t('or2_address')}</div>
            <p className="mt-1 whitespace-pre-wrap text-sm">
              {(order.delivery_address as string) || '—'}
            </p>
          </div>
        </div>

        {/* 3 — payment */}
        <div className="card space-y-2 p-4 text-sm">
          <div className="label">{t('or2_card_payment')}</div>
          <Row k={t('or2_payment')} v={t(`or2_${order.payment_method}`)} />
          {channel ? <Row k={t('or2_channel')} v={channel} /> : null}
          {order.payment_ref ? <Row k={t('or2_pay_ref')} v={order.payment_ref as string} /> : null}
          {(() => {
            const slips = ((order.payment_slips as string[]) ?? []).length
              ? (order.payment_slips as string[])
              : (order.payment_slip_url ? [order.payment_slip_url as string] : []);
            if (!slips.length) return null;
            return (
              <div className={slips.length > 1 ? 'grid grid-cols-2 gap-2' : ''}>
                {slips.map((url, i) => (
                  <a key={url} href={url} target="_blank" rel="noreferrer"
                     className="block overflow-hidden rounded-lg border border-edge">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={url} alt={`${t('or2_slip')} ${i + 1}`}
                         className="max-h-56 w-full bg-ink object-contain" />
                  </a>
                ))}
              </div>
            );
          })()}
          <Row k={t('or2_subtotal')} v={`${fmt(order.subtotal)} MMK`} />
          {Number(order.discount) > 0 && (
            <Row k={t('or2_discount')}
              v={order.discount_type === 'percent' && !hasLineDisc
                ? `${fmt(order.discount_value)}% · −${fmt(order.discount)} MMK`
                : `−${fmt(order.discount)} MMK`} />
          )}
          {Number(order.delivery_fee) > 0 && (
            <Row k={t('or2_delivery_fee')} v={`${fmt(order.delivery_fee)} MMK`} />
          )}
          <div className="flex items-baseline justify-between border-t border-edge pt-2">
            <span className="text-sm">{t('or2_grand_total')}</span>
            <span className="text-lg font-semibold tabular-nums">
              {fmt(order.grand_total)} MMK
            </span>
          </div>
          {advance > 0 && (
            <>
              <Row k={t('or2_advance')} v={`${fmt(advance)} MMK`} />
              <div className="flex items-baseline justify-between">
                <span className="text-xs text-muted">{t('or2_final_payment')}</span>
                <span className="text-sm font-medium tabular-nums text-good">
                  {fmt(balance)} MMK
                </span>
              </div>
            </>
          )}
          <Row k={t('or2_delivery_method')} v={(order.delivery_method as string) ?? '—'} />
          <Row k={t('or2_tracking')} v={(order.tracking_no as string) ?? '—'} />
        </div>

        {/* 4 — who, when, where from */}
        <div className="card space-y-2 p-4 text-sm lg:col-span-2">
          <div className="label">{t('or2_card_meta')}</div>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            <Row k={t('or2_order_id')} v={ref} />
            <Row k={t('or2_src_channel')} v={(order.order_channel_name as string) ?? '—'} />
            <Row k={t('or2_sale_type')}
              v={order.sale_type === 'wholesale' ? t('or2_wholesale') : t('or2_retail')} />
            <Row k={t('or2_seller')} v={(order.sales_person_name as string) ?? '—'} />
            <Row k={t('or2_created_by')} v={(order.created_by_name as string) ?? '—'} />
            <Row k={t('or2_order_date')} v={dateStr} />
            <Row k={t('or2_shop')} v={shop?.name ?? '—'} />
            <Row k={t('or2_source')}
              v={order.source_ad_id
                ? `ad · ${String(order.source_ad_id).slice(-8)}`
                : (order.source_type as string) ?? 'organic'} />
          </div>
          {order.note ? (
            <div className="border-t border-edge pt-2">
              <div className="text-xs text-muted">{t('or2_note')}</div>
              <p className="mt-1 whitespace-pre-wrap">{order.note as string}</p>
            </div>
          ) : null}

          {(history ?? []).length > 0 && (
            <div className="border-t border-edge pt-2 print:hidden">
              <div className="text-xs text-muted">{t('or2_history')}</div>
              <ul className="mt-1 space-y-0.5 text-[11px] text-muted">
                {(history ?? []).map((h) => (
                  <li key={h.id as string}>
                    {h.track === 'payment' ? t('or2_pay_track')
                      : h.track === 'delivery' ? t('or2_del_track')
                      : h.track === 'amount' ? t('or2_amount_track')
                      : h.track === 'money' ? t('or2_money_track')
                      : h.track === 'return' ? t('or2_return_track') : t('or2_status')}
                    : {h.track === 'return' ? (
                      <span className="text-slate-900">
                        RMA-{String(h.to_state ?? '').padStart(5, '0')}
                      </span>
                    ) : h.track === 'money' ? (
                      <span className={`tabular-nums ${Number(h.to_state) < 0 ? 'text-bad' : 'text-slate-900'}`}>
                        {Number(h.to_state) > 0 ? '+' : ''}{Number(h.to_state ?? 0).toLocaleString()}
                      </span>
                    ) : h.track === 'amount' ? (
                      <>
                        {Number(h.from_state ?? 0).toLocaleString()} →{' '}
                        <span className="text-slate-900 tabular-nums">
                          {Number(h.to_state ?? 0).toLocaleString()}
                        </span>
                      </>
                    ) : (
                      <>
                        {h.from_state ? `${t(`or2_tr_${h.from_state}`)} → ` : ''}
                        <span className="text-slate-900">
                          {h.to_state === 'cancelled' ? t('os_cancelled') : t(`or2_tr_${h.to_state}`)}
                        </span>
                      </>
                    )}
                    {' · '}{(h.actor_name as string) ?? '—'}
                    {' · '}{new Date(h.created_at as string).toLocaleString()}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex items-baseline justify-between gap-2">
      <span className="text-xs text-muted">{k}</span>
      <span className="text-right text-xs">{v}</span>
    </div>
  );
}
