-- EdgeLine Sports accounts: profiles table, sign-up trigger, row-level security.
-- Run this once in the Supabase SQL Editor (see backend/SETUP.md). Safe to run again.

-- 1) One profile row per account.
create table if not exists public.profiles (
  id                  uuid primary key references auth.users (id) on delete cascade,
  email               text,
  display_name        text,
  tier                text not null default 'free' check (tier in ('free', 'pro')),
  created_at          timestamptz not null default now(),
  stripe_customer_id  text,   -- filled in later by payments
  subscription_status text    -- filled in later by payments
);

-- 2) Create the profile automatically when someone signs up.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, display_name)
  values (new.id, new.email, nullif(split_part(coalesce(new.email, ''), '@', 1), ''))
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- Also fill in profiles for any accounts made before this script ran.
insert into public.profiles (id, email)
select u.id, u.email from auth.users u
on conflict (id) do nothing;

-- 3) Row-level security: each person can see and edit only their own row.
alter table public.profiles enable row level security;

drop policy if exists "profiles: read own" on public.profiles;
create policy "profiles: read own"
  on public.profiles for select
  to authenticated
  using ((select auth.uid()) = id);

drop policy if exists "profiles: update own" on public.profiles;
create policy "profiles: update own"
  on public.profiles for update
  to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

-- No insert or delete from the browser: rows are made by the sign-up trigger only.

-- 4) People can't change their own tier (or the payment fields).
--    Column permissions: logged-in users may only edit display_name.
revoke insert, update, delete on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (display_name) on public.profiles to authenticated;

--    Extra guard: even if permissions change later, block tier/payment edits by normal users.
create or replace function public.protect_profile_tier()
returns trigger
language plpgsql
as $$
begin
  if coalesce(auth.role(), '') in ('anon', 'authenticated') then
    if new.tier is distinct from old.tier
       or new.stripe_customer_id is distinct from old.stripe_customer_id
       or new.subscription_status is distinct from old.subscription_status
       or new.id is distinct from old.id then
      raise exception 'Only EdgeLine can change the plan on an account.';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists protect_profile_tier on public.profiles;
create trigger protect_profile_tier
  before update on public.profiles
  for each row execute procedure public.protect_profile_tier();
