import Link from 'next/link';
import { notFound } from 'next/navigation';
import { orderDetail } from '@/lib/orders';
import { getSettings } from '@/lib/crm';
import { ctx } from '@/lib/server-ctx';
import { ReceiptBody } from '@/components/Receipt';
import { CopyOrder } from '@/components/CopyOrder';
import { SaveImage } from '@/components/SaveImage';

export const dynamic = 'force-dynamic';

/** The customer-facing receipt, on its own page so it can be saved as a JPG
 *  and sent straight into the Messenger thread. */
export default async function ReceiptPage({ params }: { params: Promise<{ id: string }> }) {
  const { t, lang } = await ctx();
  const { id } = await params;
  const [data, settings] = await Promise.all([orderDetail(id), getSettings()]);
  if (!data) notFound();
  const { order, items } = data;

  const ref = `EBH-${String(order.order_no).padStart(5, '0')}`;
  const fmt = (n: unknown) => Number(n ?? 0).toLocaleString();
  // Same as the till slip: Yangon date and time whatever the server's zone is.
  const dp = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Yangon', day: 'numeric', month: 'numeric', year: 'numeric',
    hour: '2-digit', minute: '2-digit', hour12: false,
  }).formatToParts(new Date(order.created_at as string));
  const pick = (k: string) => dp.find((x) => x.type === k)?.value ?? '';
  const dateStr = `${pick('day')}/${pick('month')}/${pick('year')} ${pick('hour')}:${pick('minute')}`;
  const salesRep = (order.sales_person_name as string) || null;
  const advance = Number(order.advance_payment ?? 0);
  const balance = Number(order.grand_total ?? 0) - advance;

  const money: [string, string, boolean?][] = [
    [t('or2_subtotal'), `${fmt(order.subtotal)} MMK`],
    ...(Number(order.discount) > 0
      ? [[t('or2_discount'), `−${fmt(order.discount)} MMK`] as [string, string]] : []),
    ...(Number(order.delivery_fee) > 0
      ? [[t('or2_delivery_fee'), `${fmt(order.delivery_fee)} MMK`] as [string, string]] : []),
    [t('or2_grand_total'), `${fmt(order.grand_total)} MMK`, true],
    ...(advance > 0
      ? [[t('rc_paid'), `${fmt(advance)} MMK`] as [string, string],
         [t('rc_due'), `${fmt(balance)} MMK`] as [string, string]]
      : []),
  ];
  // The printed slip uses the same English labels as the till slip.
  const slipMoney: [string, string, boolean?][] = [
    ['Subtotal', `${fmt(order.subtotal)} MMK`],
    ...(Number(order.discount) > 0
      ? [['Discount', `-${fmt(order.discount)} MMK`] as [string, string]] : []),
    ...(Number(order.delivery_fee) > 0
      ? [['Delivery fee', `${fmt(order.delivery_fee)} MMK`] as [string, string]] : []),
    ['Total', `${fmt(order.grand_total)} MMK`, true],
    ...(advance > 0
      ? [['Paid', `${fmt(advance)} MMK`] as [string, string],
         ['Balance due', `${fmt(balance)} MMK`] as [string, string]]
      : []),
  ];

  // The branch that ships the parcel is the branch on the slip inside it.
  // Anything the branch does not fill in falls back to the business-wide
  // settings, so a new shop works before anyone edits it.
  const shop = order.msgr_shops as {
    name?: string; address?: string | null; phone?: string | null;
    receipt_name?: string | null; receipt_footer?: string | null;
  } | null;
  const shopName = settings.receipt_shop_name || settings.business_name;
  const branchName = shop?.receipt_name || shop?.name || null;
  const branchAddress = shop?.address || null;
  const branchPhone = shop?.phone || settings.receipt_phone || null;
  const footer = shop?.receipt_footer || settings.receipt_footer || null;
  const text = [
    shopName, branchName, branchAddress, branchPhone,
    settings.receipt_note || null, '',
    `${ref} · ${dateStr}`,
    `${t('rc_to')}: ${order.customer_name as string}`,
    salesRep ? `Sales rep: ${salesRep}` : null,
    order.phone ? (order.phone as string) : null,
    order.city ? (order.city as string) : null,
    '',
    ...items.map((i) => `${fmt(i.qty)} × ${i.description as string} — ${fmt(i.line_total)}`),
    '',
    ...money.map(([k, v]) => `${k}: ${v}`),
    order.delivery_method ? `${t('or2_delivery_method')}: ${order.delivery_method as string}` : null,
    '', footer,
  ].filter((l) => l !== null).join('\n');

  return (
    <div className="mx-auto max-w-lg space-y-4">
      <Link href={`/orders/${id}`} className="text-xs text-muted hover:text-brand print:hidden">
        ← {ref}
      </Link>

      <ReceiptBody
        data={{
          shopName,
          branch: branchName,
          address_line: branchAddress,
          phone: branchPhone,
          footer,
          ref, date: dateStr, salesRep,
          customer: order.customer_name as string,
          customerPhone: (order.phone as string) ?? null,
          city: (order.city as string) ?? null,
          lines: items.map((i) => ({
            qty: fmt(i.qty), name: i.description as string,
            price: fmt(i.unit_price), total: fmt(i.line_total),
          })),
          money: slipMoney,
          deliveryMethod: (order.delivery_method as string) ?? null,
          paymentMethod: t(`or2_${order.payment_method}`),
        }}
        labels={{
          to: t('rc_to'), item: t('rc_item'), amount: t('rc_amount'),
          delivery: t('or2_delivery_method'), payment: t('or2_payment'),
        }}
      />

      <div className="flex flex-wrap justify-center gap-2 print:hidden">
        <SaveImage targetId="receipt" filename={`${ref}-receipt`}
          labels={{ save: t('or2_save_jpg'), saving: t('or2_saving_jpg'),
                    failed: t('or2_jpg_failed') }} />
        <CopyOrder text={text} printTarget="receipt"
          labels={{ copy: t('or2_copy'), copied: t('or2_copied'), print: t('or2_print') }} />
      </div>
      <p className="text-center text-[11px] text-muted print:hidden">{t('rc_hint')}</p>
    </div>
  );
}
