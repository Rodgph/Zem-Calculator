alter table public.products
  add column if not exists category_prediction jsonb;
