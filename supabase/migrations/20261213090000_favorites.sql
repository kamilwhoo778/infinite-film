-- Saved looks ("favorites") per signed-in user.
-- A look is fully described by its 32-bit seed; opacity and frame are the
-- settings the user had when they hearted it.
create table if not exists public.favorites (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  seed bigint not null check (seed between 0 and 4294967295),
  name text not null check (char_length(name) between 1 and 60),
  opacity smallint not null default 100 check (opacity between 0 and 100),
  frame boolean not null default true,
  created_at timestamptz not null default now(),
  primary key (user_id, seed)
);

alter table public.favorites enable row level security;

create policy "Read own favorites" on public.favorites
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "Add own favorites" on public.favorites
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Update own favorites" on public.favorites
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "Remove own favorites" on public.favorites
  for delete to authenticated using ((select auth.uid()) = user_id);

revoke all on public.favorites from anon;
grant select, insert, update, delete on public.favorites to authenticated;
