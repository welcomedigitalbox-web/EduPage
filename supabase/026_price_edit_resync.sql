-- ---------- An edited price must move the payment state with it ----------
-- 024 put the invariant in the database, but only on the receipts side: change
-- the price of an order and `payment_status` kept whatever the old total had
-- earned. Lower it below what was already received and the order quietly held
-- money it no longer accounted for. The total is now a second input to the
-- same rule.
--
-- Overpayment is not an error state. Standard ERP practice is to leave the
-- money on the order as a credit, visible, until someone either refunds it or
-- applies it to the customer's next order — never to silently absorb it. So
-- the rail reads `done` (nothing is owed) while the view reports the excess as
-- `credit_amount` with payment_state = 'overpaid', and a refund is recorded as
-- a negative row in msgr_order_payments, which 024's trigger already handles.

create or replace function msgr_sync_order_total()
returns trigger
language plpgsql
as $$
declare
  v_got numeric := coalesce(new.amount_received, 0);
  v_del text    := coalesce(new.delivery_status, 'pending');
  v_pay text;
begin
  -- Rounding-sized differences either way are not news.
  v_pay := case
    when new.grand_total > 0 and v_got >= new.grand_total - 0.5 then 'done'
    when v_got > 0 then 'processing'
    else 'pending'
  end;

  new.payment_status := v_pay;
  new.status := case
    when new.status = 'cancelled' then 'cancelled'
    when v_del = 'done' then 'delivered'
    when v_del = 'processing' then 'shipped'
    when v_pay in ('done', 'processing') then 'confirmed'
    else 'pending'
  end;
  return new;
end;
$$;

-- BEFORE UPDATE, writing to NEW: no second UPDATE, so no recursion with the
-- receipts trigger.
drop trigger if exists msgr_orders_total_sync on msgr_orders;
create trigger msgr_orders_total_sync
  before update of grand_total on msgr_orders
  for each row
  when (old.grand_total is distinct from new.grand_total)
  execute function msgr_sync_order_total();

-- ---------- Finance sees the credit, not just the shortfall ----------
create or replace view v_msgr_receivables as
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
  o.amount_received,
  greatest(o.grand_total - o.amount_received, 0) as balance_due,
  greatest(o.amount_received - o.grand_total, 0) as credit_amount,
  case
    when o.amount_received > o.grand_total + 0.5 then 'overpaid'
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
where o.status <> 'cancelled';

-- Bring any order whose price was edited before this trigger existed in line.
update msgr_orders o
   set payment_status = case
         when o.grand_total > 0 and o.amount_received >= o.grand_total - 0.5 then 'done'
         when o.amount_received > 0 then 'processing'
         else 'pending'
       end
 where o.payment_status is distinct from case
         when o.grand_total > 0 and o.amount_received >= o.grand_total - 0.5 then 'done'
         when o.amount_received > 0 then 'processing'
         else 'pending'
       end;

notify pgrst, 'reload schema';
