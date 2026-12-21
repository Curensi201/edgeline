-- EdgeLine Sports v21: My Teams (favorites) and the Pro waitlist.
-- Run this once in the Supabase SQL Editor, after backend/schema.sql. Safe to run again.

-- 1) My Teams: one row per starred team, per account.
create table if not exists public.favorites (
  user_id    uuid not null references auth.users (id) on delete cascade,
  league     text not null check (league in ('NFL', 'NBA', 'MLB', 'NHL')),
  team       text not null check (char_length(team) between 1 and 10),
  created_at timestamptz not null default now(),
  primary key (user_id, league, team)
);

alter table public.favorites enable row level security;

drop policy if exists "favorites: read own" on public.favorites;
create policy "favorites: read own"
  on public.favorites for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "favorites: add own" on public.favorites;
create policy "favorites: add own"
  on public.favorites for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "favorites: remove own" on public.favorites;
create policy "favorites: remove own"
  on public.favorites for delete
  to authenticated
  using ((select auth.uid()) = user_id);

revoke all on public.favorites from anon;
grant select, insert, delete on public.favorites to authenticated;

-- 2) Pro waitlist: "Notify me when Pro opens".
create table if not exists public.waitlist (
  id         bigserial primary key,
  email      text not null check (char_length(email) between 3 and 254 and email like '%_@_%.__%'),
  user_id    uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

create unique index if not exists waitlist_email_lower_key on public.waitlist (lower(email));

alter table public.waitlist enable row level security;

-- Anyone can join. A logged-in person can only join under their own account id.
drop policy if exists "waitlist: join" on public.waitlist;
create policy "waitlist: join"
  on public.waitlist for insert
  to anon, authenticated
  with check (user_id is null or user_id = (select auth.uid()));

-- Logged-in people can see only their own entry, so the button can say "You're on the list".
drop policy if exists "waitlist: read own" on public.waitlist;
create policy "waitlist: read own"
  on public.waitlist for select
  to authenticated
  using (user_id is not null and (select auth.uid()) = user_id);

-- Insert only: nobody can read the list, change it or delete from it through the app.
revoke all on public.waitlist from anon, authenticated;
grant insert on public.waitlist to anon, authenticated;
grant select on public.waitlist to authenticated;
grant usage, select on sequence public.waitlist_id_seq to anon, authenticated;
