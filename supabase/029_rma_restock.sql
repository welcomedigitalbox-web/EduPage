-- ---------- Putting returned goods back on the shelf ----------
-- store_inventory has no trigger behind it, so stock moves only when someone
-- writes the number. The POS records every such move in stock_adjustments with
-- the before and after figure; a return must do the same, or the POS's own
-- stock report and this one will quietly disagree.
--
-- One function owns it, and it marks the return restocked, so pressing the
-- button twice cannot add the goods twice.

create or replace function msgr_restock_return(p_return uuid)
returns jsonb
language plpgsql
security definer
as $$
declare
  v_store   text;
  v_done    timestamptz;
  v_restock boolean;
  r         record;
  v_before  numeric;
  v_after   numeric;
  v_lines   int := 0;
  v_skipped int := 0;
begin
  select rt.restocked_at, rt.restock, o.source_store_id
    into v_done, v_restock, v_store
    from msgr_order_returns rt
    join msgr_orders o on o.id = rt.order_id
   where rt.id = p_return;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'return not found');
  end if;
  if v_done is not null then
    return jsonb_build_object('ok', false, 'error', 'already restocked');
  end if;
  if not v_restock then
    return jsonb_build_object('ok', false, 'error', 'this return is not marked for restock');
  end if;
  if v_store is null then
    -- Without a store there is no shelf to put it back on.
    return jsonb_build_object('ok', false, 'error', 'the order has no source store');
  end if;

  for r in
    select product_id, variant_id, sum(qty) as qty
      from msgr_order_return_items
     where return_id = p_return and product_id is not null and qty > 0
     group by product_id, variant_id
  loop
    select stock_qty into v_before
      from store_inventory
     where store_id = v_store and product_id = r.product_id
       and variant_id is not distinct from r.variant_id;

    if v_before is null then
      insert into store_inventory (store_id, product_id, variant_id, stock_qty, updated_at)
      values (v_store, r.product_id, r.variant_id, r.qty, now());
      v_before := 0;
      v_after  := r.qty;
    else
      v_after := v_before + r.qty;
      update store_inventory
         set stock_qty = v_after, updated_at = now()
       where store_id = v_store and product_id = r.product_id
         and variant_id is not distinct from r.variant_id;
    end if;

    insert into stock_adjustments
      (store_id, product_id, variant_id, before_qty, after_qty, reason, note)
    values
      (v_store, r.product_id, r.variant_id, v_before, v_after, 'rma_return',
       'RMA ' || p_return::text);

    v_lines := v_lines + 1;
  end loop;

  select count(*) into v_skipped
    from msgr_order_return_items
   where return_id = p_return and (product_id is null or qty <= 0);

  update msgr_order_returns
     set restocked_at = now(), status = 'received'
   where id = p_return;

  return jsonb_build_object('ok', true, 'lines', v_lines, 'skipped', v_skipped);
end;
$$;

notify pgrst, 'reload schema';
