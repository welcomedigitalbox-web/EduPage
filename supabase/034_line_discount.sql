-- Discount on a single line: a flat amount, a percentage, or free of charge.
-- line_total stays unit_price x qty (the gross). The money taken off is added
-- into msgr_orders.discount, so finance (trade_discount) and every receipt keep
-- working unchanged.
alter table public.msgr_order_items
  add column if not exists disc_type  text    not null default 'none',
  add column if not exists disc_value numeric not null default 0;
