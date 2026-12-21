-- An online line carries the product it sold
--
-- The order form has always had a catalogue picker, but using it was
-- optional: staff could type a name and move on, and because the online
-- warehouse is not stocked yet, that is what happened to nearly every line.
-- A line with no product moves no stock and carries no cost, so the sale
-- reads as pure margin.
--
-- The form now refuses to save an unlinked line unless the person ticks
-- "not in catalogue" outright. This side makes sure the link has somewhere
-- to land, and that finance reads it before falling back to guesswork:
--
--   1. product_id on the line     - what the picker chose
--   2. the item map               - a name a person matched once
--   3. barcode = SKU              - typed by hand
--
-- off_catalog records that someone said the product is not in the POS yet.
-- Those lines are the backlog: each one is a product that should be added.

alter table public.msgr_order_items
  add column if not exists product_id  uuid references public.products(id),
  add column if not exists variant_id  uuid references public.product_variants(id),
  add column if not exists off_catalog boolean not null default false;

create index if not exists msgr_order_items_product_idx
  on public.msgr_order_items (product_id);

comment on column public.msgr_order_items.off_catalog is
  'The seller said this product is not in the POS catalogue yet';

-- ---------------------------------------------------------------------
-- Resolving a line to a product
-- ---------------------------------------------------------------------

create or replace function public.fin_online_item_product(
  p_barcode     text,
  p_description text,
  p_product_id  uuid default null
)
returns uuid
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(
    -- what the seller picked
    (select p.id from public.products p where p.id = p_product_id),
    -- what a person confirmed once
    (select m.product_id from public.fin_online_item_map m
      where lower(btrim(m.description)) = lower(btrim(coalesce(p_description, '')))),
    -- a barcode typed by hand
    (select p.id from public.products p
      where nullif(btrim(coalesce(p_barcode, '')), '') is not null
        and lower(p.sku) = lower(btrim(p_barcode))
      limit 1)
  );
$$;

grant execute on function public.fin_online_item_product(text, text, uuid) to authenticated;

-- ---------------------------------------------------------------------
-- Costing reads the line's own product first
-- ---------------------------------------------------------------------

create or replace function public.fin_cost_online_order(p_order_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  o         record;
  v_cost    numeric;
  v_store   text;
  v_unknown integer;
begin
  select * into o from public.msgr_orders where id = p_order_id;
  if not found then return null; end if;

  select count(*) into v_unknown
    from public.msgr_order_items i
   where i.order_id = o.id
     and coalesce(i.qty, 0) > 0
     and public.fin_online_item_product(i.barcode, i.description, i.product_id) is null;

  if v_unknown > 0 then
    return null;                       -- shows in fin_online_cost_gaps
  end if;

  v_store := public.fin_shop_store(o.shop_id);

  select sum(round(public.item_cost(
                     public.fin_online_item_product(i.barcode, i.description, i.product_id),
                     i.variant_id) * i.qty, 2))
    into v_cost
    from public.msgr_order_items i
   where i.order_id = o.id and coalesce(i.qty, 0) > 0;

  return public.fin_post_cogs(
    'msgr_order_cogs', o.id, v_store,
    coalesce(o.order_date, current_date), v_cost,
    'Cost · online order #' || coalesce(o.order_no::text, ''));
end;
$$;

grant execute on function public.fin_cost_online_order(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- What is still unmatched, and what was sold off-catalogue on purpose
-- ---------------------------------------------------------------------

drop view if exists public.fin_online_item_suggestions;
drop view if exists public.fin_online_cost_gaps;

create view public.fin_online_cost_gaps as
select lower(btrim(i.description))        as description,
       count(*)                           as lines,
       count(distinct i.order_id)         as orders,
       sum(i.qty)                         as total_qty,
       sum(i.line_total)                  as total_sold,
       max(i.barcode)                     as last_barcode,
       bool_or(i.off_catalog)             as said_not_in_catalogue
from public.msgr_orders o
join public.msgr_order_items i on i.order_id = o.id
where coalesce(o.status, '') not in ('pending', 'cancelled', 'void')
  and coalesce(i.qty, 0) > 0
  and public.fin_online_item_product(i.barcode, i.description, i.product_id) is null
group by lower(btrim(i.description))
order by sum(i.line_total) desc nulls last;

grant select on public.fin_online_cost_gaps to authenticated;

create view public.fin_online_item_suggestions as
select g.description,
       g.orders,
       g.total_sold,
       g.said_not_in_catalogue,
       p.id   as suggested_product_id,
       p.sku  as suggested_sku,
       p.name as suggested_name
from public.fin_online_cost_gaps g
left join lateral (
  select p.id, p.sku, p.name
  from public.products p
  where p.is_active
    and (lower(p.name) like '%' || g.description || '%'
         or g.description like '%' || lower(p.name) || '%')
  order by abs(length(p.name) - length(g.description))
  limit 1
) p on true;

grant select on public.fin_online_item_suggestions to authenticated;
