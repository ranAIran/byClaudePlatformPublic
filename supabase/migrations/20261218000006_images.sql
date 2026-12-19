-- R80 · encrypted photo sync. The full picture of a photo item (up to 1280 px JPEG) is encrypted on the
-- device with the vault's data key and kept here, one row per picture; other devices fetch it when it is
-- opened. The server sees only the vault, the picture id, its size and which device sent it.
-- Rules like the records: members read, writers add (as themselves), only the owner's devices delete;
-- a picture never changes, so there is no update.
create table if not exists public.images (
  vault_id uuid not null references public.vaults(id) on delete cascade,
  id text not null check (id ~ '^img_[a-z0-9]{4,40}$'),
  device text not null default (auth.uid())::text,
  created_at timestamptz not null default now(),
  mime text not null default 'image/jpeg' check (mime in ('image/jpeg', 'image/png', 'image/webp')),
  key_version int not null default 1,
  iv text not null,
  ciphertext text not null check (length(ciphertext) <= 4000000),
  primary key (vault_id, id)
);
alter table public.images enable row level security;

drop policy if exists img_read on public.images;
create policy img_read on public.images for select to authenticated using (public.is_member(vault_id));
drop policy if exists img_add on public.images;
create policy img_add on public.images for insert to authenticated
  with check (public.is_member(vault_id, true) and device = (auth.uid())::text);
drop policy if exists img_remove on public.images;
create policy img_remove on public.images for delete to authenticated using (public.can_manage(vault_id));

-- Auto-grant is off in this project (migration 1): no grant = "permission denied for table".
grant select, insert, delete on public.images to authenticated;
