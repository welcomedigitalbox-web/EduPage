/** The rules for what a valid order looks like — written once and imported by
 *  both the form and the API route, because a rule that only the browser
 *  enforces is not a rule. */

// 'pending' is for an order taken before the customer has said how they will
// pay — it takes no money, so it behaves like COD until someone changes it.
export const PAYMENT_METHODS = ['pending', 'cod', 'deposit', 'transfer'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export interface RuleLine {
  description: string; unit_price: number | ''; qty: number | '';
  product_id?: string | null;
  off_catalog?: boolean;
  /** 'none' | 'amount' (MMK off the line) | 'percent' | 'foc' (free of charge). */
  disc_type?: string;
  disc_value?: number | '';
}

export interface RuleInput {
  /** Set when an existing order is being edited. */
  id?: string | null;
  /** Settings: no line may be sold outside the warehouse list. */
  require_catalog_item?: boolean;
  customer_name?: string;
  phone?: string | null;
  shop_id?: string | null;
  order_date?: string;
  payment_method?: string;
  payment_channel_id?: string | null;
  payment_slip_url?: string | null;
  payment_slips?: string[];
  sales_person_id?: string | null;
  advance_payment?: number;
  discount?: number;
  /** 'amount' (MMK off) or 'percent' (% of the subtotal). */
  discount_type?: string;
  /** What was typed — MMK when the type is amount, the percentage when not. */
  discount_value?: number;
  delivery_fee?: number;
  order_channel_id?: string | null;
  sale_type?: string;
  items: RuleLine[];
}

/** Myanmar mobile numbers arrive as 09…, +959…, 959… and with spaces or
 *  dashes in them. They are stored one way so search and dedupe can work. */
export function normalizePhone(raw: string | null | undefined): string {
  const d = (raw ?? '').replace(/[^\d+]/g, '');
  if (!d) return '';
  let n = d.replace(/^\+/, '');
  if (n.startsWith('959')) n = '0' + n.slice(2);
  else if (n.startsWith('9') && !n.startsWith('09')) n = '0' + n;
  return n;
}

export function phoneLooksValid(raw: string | null | undefined): boolean {
  const n = normalizePhone(raw);
  if (!n) return true;                       // optional field
  return /^09\d{7,9}$/.test(n);
}

/** The money actually taken off, whichever way it was entered. A percentage is
 *  always of the items' subtotal — never of the delivery fee, which is a cost
 *  the shop passes on rather than something it can discount. */
export function discountAmount(
  subtotal: number, type: string | undefined, value: number | undefined, fallback?: number
): number {
  const v = Number(value ?? 0);
  if (type === 'percent') return Math.round((subtotal * Math.min(v, 100)) / 100);
  // An order saved before the two fields existed only has the plain amount.
  return v || Number(fallback ?? 0);
}

/** Money taken off one line. FOC is the whole line; a flat amount can never
 *  exceed the line; a percentage is of the line's own gross. */
export function lineDiscount(l: {
  unit_price?: number | ''; qty?: number | ''; disc_type?: string; disc_value?: number | '';
}): number {
  const gross = Number(l.unit_price || 0) * Number(l.qty || 0);
  const v = Number(l.disc_value || 0);
  if (l.disc_type === 'foc') return gross;
  if (l.disc_type === 'percent') return Math.round((gross * Math.min(Math.max(v, 0), 100)) / 100);
  if (l.disc_type === 'amount') return Math.min(Math.max(v, 0), gross);
  return 0;
}

/** Subtotal is the gross of all lines. `discount` is everything taken off:
 *  line discounts first, then the bill discount on what is left. */
export function discountBreakdown(
  items: RuleLine[], type: string | undefined, value: number | undefined
) {
  const subtotal = (items ?? []).reduce(
    (a, l) => a + Number(l.unit_price || 0) * Number(l.qty || 0), 0
  );
  const line_discount = (items ?? []).reduce((a, l) => a + lineDiscount(l), 0);
  const bill_discount = Math.min(
    discountAmount(subtotal - line_discount, type, value), subtotal - line_discount
  );
  return { subtotal, line_discount, bill_discount, discount: line_discount + bill_discount };
}

export function orderMoney(input: RuleInput) {
  const { subtotal, line_discount, bill_discount, discount } = discountBreakdown(
    input.items, input.discount_type, input.discount_value
  );
  const delivery = Number(input.delivery_fee || 0);
  const grand_total = Math.max(0, subtotal - discount + delivery);
  const advance = Number(input.advance_payment || 0);
  return {
    subtotal, discount, line_discount, bill_discount, delivery, grand_total, advance,
    cod_due: Math.max(0, grand_total - advance),
  };
}

/** What the advance *must* be for a given payment method, or null when the
 *  method leaves it up to the person taking the order. */
export function requiredAdvance(method: string, grand_total: number): number | null {
  if (method === 'pending' || method === 'cod') return 0;
  if (method === 'transfer') return grand_total;
  return null;                                // deposit: any partial amount
}

export type FieldKey =
  | 'customer_name' | 'phone' | 'shop_id' | 'order_date'
  | 'items' | 'discount' | 'delivery_fee' | 'advance_payment' | 'payment_channel_id'
  | 'payment_slip_url' | 'sales_person_id' | 'discount_value' | 'order_channel_id';

/** Returns a message key per offending field. The caller maps keys to text so
 *  the same rules can speak Burmese in the form and English in the log. */
export function validateOrder(input: RuleInput): Partial<Record<FieldKey, string>> {
  const e: Partial<Record<FieldKey, string>> = {};
  const m = orderMoney(input);

  if (!input.customer_name?.trim()) e.customer_name = 'required';
  if (!phoneLooksValid(input.phone)) e.phone = 'bad_phone';
  if (!input.shop_id) e.shop_id = 'required';

  const lines = (input.items ?? []).filter((l) => l.description?.trim());
  if (!lines.length) e.items = 'no_lines';
  else if (lines.some((l) => Number(l.qty || 0) <= 0)) e.items = 'bad_qty';
  else if (lines.some((l) => Number(l.unit_price || 0) < 0)) e.items = 'bad_price';
  else if (m.subtotal <= 0) e.items = 'zero_total';
  // The catalogue comes from the warehouse, so a line with no product behind
  // it moves no stock. That is allowed, but only as a decision somebody made:
  // otherwise it is a product nobody remembered to pick.
  else if (lines.some((l) => !l.product_id && (input.require_catalog_item || !l.off_catalog))) {
    e.items = 'pick_product';
  }

  const dv = Number(input.discount_value ?? input.discount ?? 0);
  if (dv < 0) e.discount_value = 'negative';
  else if (input.discount_type === 'percent' && dv > 100) e.discount_value = 'over_percent';
  else if (m.discount > m.subtotal) e.discount_value = 'over_subtotal';
  if (m.delivery < 0) e.delivery_fee = 'negative';

  const method = input.payment_method || 'cod';
  // These rules shape the money an order STARTS with. On an edit the advance
  // is a receipt that already happened — it can legitimately be more or less
  // than the new total, and forcing it to match is what blocked a price
  // correction on a prepaid order. Money is adjusted in the payments panel.
  if (!input.id) {
    const need = requiredAdvance(method, m.grand_total);
    if (m.advance < 0) e.advance_payment = 'negative';
    else if (m.advance > m.grand_total) e.advance_payment = 'over_total';
    else if (need !== null && Math.abs(m.advance - need) > 0.005) {
      e.advance_payment = method === 'transfer' ? 'transfer_full' : 'cod_no_advance';
    } else if (need === null && m.advance <= 0) {
      e.advance_payment = 'deposit_required';
    }
  }

  // Money that has already arrived came through *something*, and finance
  // cannot reconcile a deposit that names no wallet.
  if (m.advance > 0 && !input.payment_channel_id) e.payment_channel_id = 'channel_required';
  // Money that arrived by transfer has a slip. Without it nobody can prove the
  // transfer happened, and "the customer said they sent it" is not proof.
  const slips = input.payment_slips ?? (input.payment_slip_url ? [input.payment_slip_url] : []);
  if (m.advance > 0 && slips.length === 0) e.payment_slip_url = 'slip_required';

  if (!input.sales_person_id) e.sales_person_id = 'seller_required';
  if (!input.order_channel_id) e.order_channel_id = 'channel_src_required';

  if (input.order_date) {
    const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Yangon' });
    if (input.order_date > today) e.order_date = 'future';
  }

  return e;
}
