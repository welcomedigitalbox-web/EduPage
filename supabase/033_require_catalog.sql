-- ---------- The switch that closes the escape hatch ----------
-- Off-catalogue lines are allowed while the warehouse stock figures are still
-- being corrected. Turn this on in Settings once they are trusted, and the
-- order form will refuse any line that is not a warehouse product.

alter table msgr_settings
  add column if not exists require_catalog_item boolean not null default false;

notify pgrst, 'reload schema';
