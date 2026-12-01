-- Rode no SQL Editor para adicionar o status manual de anúncio a bancos existentes.

alter table public.products
  add column if not exists listing_created boolean not null default false;
