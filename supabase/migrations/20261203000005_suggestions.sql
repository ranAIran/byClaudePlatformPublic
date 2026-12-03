-- R93 stage 2 · Claude suggests, the owner decides.
-- Any approved device of the vault (including the read-only agent) may ADD a suggestion; only the owner's
-- phone or computer (can_manage) may answer or remove one. The content is encrypted with the vault's data
-- key like every record: the server sees only who, when and the status.
create table if not exists public.suggestions (
  id uuid primary key default gen_random_uuid(),
  vault_id uuid not null references public.vaults(id) on delete cascade,
  device text not null default (auth.uid())::text,
  created_at timestamptz not null default now(),
  status text not null default 'open' check (status in ('open', 'accepted', 'dismissed')),
  answered_at timestamptz,
  key_version int not null default 1,
  iv text not null,
  ciphertext text not null
);
create index if not exists suggestions_vault on public.suggestions (vault_id, created_at);
alter table public.suggestions enable row level security;

drop policy if exists sg_read on public.suggestions;
create policy sg_read on public.suggestions for select to authenticated using (public.is_member(vault_id));
drop policy if exists sg_add on public.suggestions;
create policy sg_add on public.suggestions for insert to authenticated
  with check (public.is_member(vault_id) and device = (auth.uid())::text and status = 'open' and answered_at is null);
drop policy if exists sg_answer on public.suggestions;
create policy sg_answer on public.suggestions for update to authenticated using (public.can_manage(vault_id)) with check (public.can_manage(vault_id));
drop policy if exists sg_remove on public.suggestions;
create policy sg_remove on public.suggestions for delete to authenticated using (public.can_manage(vault_id));

-- Auto-grant is off in this project (see migration 1): every new table needs its grant, or every call gets
-- "permission denied for table" before RLS is even asked.
grant select, insert, update, delete on public.suggestions to authenticated;
