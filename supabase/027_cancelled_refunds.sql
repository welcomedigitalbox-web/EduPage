-- ---------- A cancelled order still owes the customer their money ----------
-- v_msgr_receivables hid cancelled orders entirely. That is right for money
-- coming in, and wrong for money going out: cancel an order that was paid for
-- and the refund owed disappeared from finance's view of the world.
--
-- A cancelled order's obligation is zero, so everything received on it is a
-- credit to return. It is listed with that credit until a refund (a negative
-- row in msgr_order_payments) brings the balance back to nothing.

-- `create or replace view` cannot add a column in the middle of the list, so
-- the view is dropped first. Nothing else depends on it.
drop view if exists v_msgr_receivables cascade;

create view v_msgr_receivables as
select
  o.id                as order_id,
  ('EBH-' || lpad(o.order_no::text, 5, '0')) as order_ref,
  o.order_date,
  o.customer_name,
  o.phone,
  o.city,
  o.delivery_address,
  o.delivery_method,
  s.name              as shop,
  o.sales_person_name,
  o.order_channel_name,
  o.sale_type,
  o.payment_method,
  o.status,
  o.payment_status,
  o.delivery_status,
  o.subtotal,
  o.discount,
  o.delivery_fee,
  o.grand_total,
  -- What the order claims: nothing, once it is cancelled.
  case when o.status = 'cancelled' then 0 else o.grand_total end as amount_owed,
  o.amount_received,
  greatest(
    (case when o.status = 'cancelled' then 0 else o.grand_total end) - o.amount_received, 0
  ) as balance_due,
  greatest(
    o.amount_received - (case when o.status = 'cancelled' then 0 else o.grand_total end), 0
  ) as credit_amount,
  case
    when o.amount_received
         > (case when o.status = 'cancelled' then 0 else o.grand_total end) + 0.5
      then 'overpaid'
    when o.status = 'cancelled' then 'cancelled'
    when o.grand_total > 0 and o.amount_received >= o.grand_total - 0.5 then 'paid'
    when o.amount_received > 0 then 'partial'
    else 'unpaid'
  end                 as payment_state,
  o.source_type,
  o.source_ad_id,
  o.created_at,
  o.updated_at
from msgr_orders o
left join msgr_shops s on s.id = o.shop_id
-- Cancelled orders stay out unless money is still sitting on them.
where o.status <> 'cancelled' or o.amount_received <> 0;

notify pgrst, 'reload schema';
