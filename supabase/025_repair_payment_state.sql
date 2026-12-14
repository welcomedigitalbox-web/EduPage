-- ---------- Repair orders whose advance never became a receipt ----------
-- The order form wrote amount_received straight onto the order, so the
-- trigger never ran: those orders show money received, an empty payment
-- history, and a payment rail still sitting at pending.

insert into msgr_order_payments
  (order_id, amount, channel_id, channel_name, ref, slips, paid_at, note)
select o.id, o.advance_payment, o.payment_channel_id, c.name, o.payment_ref,
       coalesce(o.payment_slips, '[]'::jsonb), o.order_date, 'advance at order'
  from msgr_orders o
  left join msgr_payment_channels c on c.id = o.payment_channel_id
 where o.advance_payment > 0
   and not exists (select 1 from msgr_order_payments p where p.order_id = o.id);

-- The insert fires the trigger, which fixes those. This catches the rest —
-- orders whose payment_status was never recomputed after 024.
update msgr_orders o
   set amount_received = coalesce(p.total, 0),
       payment_status = case
         when o.grand_total > 0 and coalesce(p.total, 0) >= o.grand_total - 0.5 then 'done'
         when coalesce(p.total, 0) > 0 then 'processing'
         else 'pending'
       end
  from (select id from msgr_orders) ids
  left join (select order_id, sum(amount) as total
               from msgr_order_payments group by order_id) p on p.order_id = ids.id
 where o.id = ids.id;
