-- ==============================================================================
-- Kharcha Book — Optional Supabase User Profiles Schema & RLS Policies
-- IMPORTANT: Financial transactions stay 100% LOCAL on the device.
-- Do NOT create transaction/budget/debt sync tables here.
-- ==============================================================================

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null default '' check (char_length(full_name) <= 80),
  email text not null default '',
  updated_at timestamptz not null default now()
);

-- Enable Row Level Security (mandatory)
alter table public.profiles enable row level security;

-- Drop & recreate idempotent policies so users can ONLY access their own profile
drop policy if exists "Users can view own profile" on public.profiles;
create policy "Users can view own profile"
  on public.profiles
  for select
  using (auth.uid() = id);

drop policy if exists "Users can insert own profile" on public.profiles;
create policy "Users can insert own profile"
  on public.profiles
  for insert
  with check (auth.uid() = id);

drop policy if exists "Users can update own profile" on public.profiles;
create policy "Users can update own profile"
  on public.profiles
  for update
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- Prevent accidental deletion from client unless triggered by auth.users cascade
drop policy if exists "Users can delete own profile" on public.profiles;

-- Automatically create a profile row when a new auth user signs up
create or replace function public.handle_new_kharcha_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, email, updated_at)
  values (
    new.id,
    left(coalesce(new.raw_user_meta_data ->> 'full_name', ''), 80),
    coalesce(new.email, ''),
    now()
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created_kharcha on auth.users;
create trigger on_auth_user_created_kharcha
  after insert on auth.users
  for each row
  execute function public.handle_new_kharcha_user();
