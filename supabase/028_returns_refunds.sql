-- ---------- Returns (RMA) and refund requests ----------
-- Two separate things that usually travel together:
--   a RETURN is goods coming back, and
--   a REFUND is money going out.
-- A return normally raises a refund request, but a refund can exist without a
-- return (a cancelled order, a price correction) and a return can exist
-- without a refund (an exchange). So they are two tables, linked.
--
-- Nobody in this app moves the money. Staff raise the request; the finance app
-- reads v_msgr_refund_queue, pays it, and writes the negative receipt into
-- msgr_order_payments — which is what makes the order's balance move. That
-- keeps one owner for the money: the receipts table.

create table if not exists msgr_order_returns (
  id            uuid primary key default gen_random_uuid(),
  order_id      uuid not null references msgr_orders(id) on delete cascade,
  rma_no        bigserial,
  reason        text not null,                  -- damaged | wrong_item | not_wanted | other
  note          text,
  restock       boolean not null default false, -- goods fit to sell again
  restocked_at  timestamptz,                    -- set when stock was actually put back
  status        text not null default 'open',   -- open | received | closed | rejected
  created_by      uuid references msgr_users(id) on delete set null,
  created_by_name text,
  created_at    timestamptz not null default now(),
  closed_at     timestamptz
);

create table if not exists msgr_order_return_items (
  id           uuid primary key default gen_random_uuid(),
  return_id    uuid not null references msgr_order_returns(id) on delete cascade,
  barcode      text,
  product_id   uuid,
  variant_id   uuid,
  description  text not null,
  unit_price   numeric not null default 0,
  qty          numeric not null default 0,
  line_total   numeric not null default 0
);

create table if not exists msgr_refund_requests (
  id            uuid primary key default gen_random_uuid(),
  order_id      uuid not null references msgr_orders(id) on delete cascade,
  return_id     uuid references msgr_order_returns(id) on delete set null,
  req_no        bigserial,
  amount        numeric not null check (amount > 0),
  reason        text not null,                  -- return | cancelled | price_correction | overpaid | other
  note          text,
  -- Where the money goes back to. Typed by the person taking the call, because
  -- the wallet that paid is not always the wallet that wants it back.
  payout_channel_id uuid references msgr_payment_channels(id) on delete set null,
  payout_name   text,
  payout_phone  text,
  payout_account text,
  status        text not null default 'pending', -- pending | paid | rejected
  payment_id    uuid references msgr_order_payments(id) on delete set null,
  requested_by      uuid references msgr_users(id) on delete set null,
  requested_by_name text,
  requested_at  timestamptz not null default now(),
  decided_by_name text,
  decided_at    timestamptz,
  decision_note text
);

create index if not exists msgr_returns_order_idx  on msgr_order_returns(order_id);
create index if not exists msgr_refunds_order_idx  on msgr_refund_requests(order_id);
create index if not exists msgr_refunds_status_idx on msgr_refund_requests(status, requested_at desc);

alter table msgr_order_returns      enable row level security;
alter table msgr_order_return_items enable row level security;
alter table msgr_refund_requests    enable row level security;

-- ---------- What finance reads ----------
-- One row per refund still owed, with the order's own numbers beside it so the
-- finance app never has to re-derive them.
create or replace view v_msgr_refund_queue as
select
  r.id              as request_id,
  ('RF-' || lpad(r.req_no::text, 5, '0'))  as request_ref,
  r.status,
  r.amount,
  r.reason,
  r.note,
  r.payout_name,
  r.payout_phone,
  r.payout_account,
  c.name            as payout_channel,
  r.requested_by_name,
  r.requested_at,
  r.decided_by_name,
  r.decided_at,
  r.payment_id,
  o.id              as order_id,
  ('EBH-' || lpad(o.order_no::text, 5, '0')) as order_ref,
  o.customer_name,
  o.phone,
  o.status          as order_status,
  o.grand_total,
  o.amount_received,
  greatest(o.amount_received - (case when o.status = 'cancelled' then 0 else o.grand_total end), 0)
                    as credit_on_order,
  rt.id             as return_id,
  ('RMA-' || lpad(rt.rma_no::text, 5, '0')) as return_ref,
  rt.reason         as return_reason,
  rt.restock,
  rt.restocked_at
from msgr_refund_requests r
join msgr_orders o on o.id = r.order_id
left join msgr_order_returns rt on rt.id = r.return_id
left join msgr_payment_channels c on c.id = r.payout_channel_id;

-- Returns with their lines rolled up, for the warehouse and for reporting.
create or replace view v_msgr_returns as
select
  rt.id            as return_id,
  ('RMA-' || lpad(rt.rma_no::text, 5, '0')) as return_ref,
  rt.status, rt.reason, rt.note, rt.restock, rt.restocked_at,
  rt.created_by_name, rt.created_at,
  o.id             as order_id,
  ('EBH-' || lpad(o.order_no::text, 5, '0')) as order_ref,
  o.customer_name, o.phone, o.source_store_id, o.shop_id,
  coalesce(sum(i.qty), 0)        as qty_returned,
  coalesce(sum(i.line_total), 0) as value_returned
from msgr_order_returns rt
join msgr_orders o on o.id = rt.order_id
left join msgr_order_return_items i on i.return_id = rt.id
group by rt.id, o.id;

notify pgrst, 'reload schema';
