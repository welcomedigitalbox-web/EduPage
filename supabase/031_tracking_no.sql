-- ---------- The courier's waybill number ----------
-- Staff were keeping it in a notebook, or in the order note, which meant
-- "where is this parcel" could not be answered from the order itself and the
-- number could not be searched. It belongs on the order.

alter table msgr_orders
  add column if not exists tracking_no text;

create index if not exists msgr_orders_tracking_idx
  on msgr_orders (tracking_no) where tracking_no is not null;

notify pgrst, 'reload schema';
