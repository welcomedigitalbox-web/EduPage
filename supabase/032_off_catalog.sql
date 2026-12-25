-- ---------- Lines that are deliberately not from the catalogue ----------
-- Once the catalogue comes from the warehouse, a line with no product behind
-- it is either a mistake or a decision. The difference matters: a mistake
-- should be caught at the form, a decision should be counted. So the person
-- taking the order says which it is, and the answer is kept on the line.

alter table msgr_order_items
  add column if not exists off_catalog boolean not null default false;

notify pgrst, 'reload schema';
