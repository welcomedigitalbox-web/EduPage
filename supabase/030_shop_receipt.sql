-- ---------- A branch's own address on its own receipts ----------
-- One shop name and one phone number for the whole business meant a Mandalay
-- customer got a Yangon address on the slip in the parcel. The fulfilment
-- shop already decides where the parcel ships from, so it decides what the
-- receipt says too; the global settings stay as the fallback.

alter table msgr_shops
  add column if not exists phone          text,
  add column if not exists receipt_name   text,   -- branch line, if it differs
  add column if not exists receipt_footer text;   -- branch-specific footer

notify pgrst, 'reload schema';
