-- ChemTrack initial schema. Review with your institution before production use.
create extension if not exists pgcrypto;

create type public.lab_role as enum ('admin', 'member', 'viewer');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  role public.lab_role not null default 'viewer',
  created_at timestamptz not null default now()
);

create table public.chemicals (
  id uuid primary key default gen_random_uuid(),
  preferred_name text not null,
  formula text,
  cas_number text,
  manufacturer text,
  synonyms text[] not null default '{}',
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

create table public.locations (
  id uuid primary key default gen_random_uuid(),
  building text,
  room text,
  cabinet text,
  shelf text,
  position text,
  notes text,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

create table public.containers (
  id uuid primary key default gen_random_uuid(),
  chemical_id uuid not null references public.chemicals(id),
  location_id uuid references public.locations(id),
  quantity text,
  concentration text,
  label_text text,
  verification_status text not null default 'pending'
    check (verification_status in ('pending','human_verified','needs_review')),
  is_active boolean not null default true,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.container_photos (
  id uuid primary key default gen_random_uuid(),
  container_id uuid not null references public.containers(id) on delete cascade,
  storage_path text not null,
  photo_type text not null default 'label',
  uploaded_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

create table public.audit_log (
  id bigint generated always as identity primary key,
  actor_id uuid references auth.users(id),
  action text not null,
  table_name text not null,
  record_id uuid,
  details jsonb not null default '{}',
  created_at timestamptz not null default now()
);

-- Private bucket. Add storage policies before allowing uploads.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('chemical-photos','chemical-photos',false,10485760,array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

alter table public.profiles enable row level security;
alter table public.chemicals enable row level security;
alter table public.locations enable row level security;
alter table public.containers enable row level security;
alter table public.container_photos enable row level security;
alter table public.audit_log enable row level security;

-- This starter uses one shared lab workspace. Only authenticated users can read.
-- Production deployment should add invitation/allow-list controls and role-based write policies.
create policy "authenticated read profiles" on public.profiles for select to authenticated using (true);
create policy "users update own profile" on public.profiles for update to authenticated using (auth.uid() = id) with check (auth.uid() = id);

create policy "authenticated read chemicals" on public.chemicals for select to authenticated using (true);
create policy "authenticated insert chemicals" on public.chemicals for insert to authenticated with check (auth.uid() = created_by);
create policy "authenticated update chemicals" on public.chemicals for update to authenticated using (true) with check (true);

create policy "authenticated read locations" on public.locations for select to authenticated using (true);
create policy "authenticated insert locations" on public.locations for insert to authenticated with check (auth.uid() = created_by);
create policy "authenticated update locations" on public.locations for update to authenticated using (true) with check (true);

create policy "authenticated read containers" on public.containers for select to authenticated using (true);
create policy "authenticated insert containers" on public.containers for insert to authenticated with check (auth.uid() = created_by);
create policy "authenticated update containers" on public.containers for update to authenticated using (true) with check (true);

create policy "authenticated read photos" on public.container_photos for select to authenticated using (true);
create policy "authenticated insert photos" on public.container_photos for insert to authenticated with check (auth.uid() = uploaded_by);

create policy "authenticated read audit" on public.audit_log for select to authenticated using (true);

-- Auto-create a viewer profile for every newly registered account.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles(id, display_name, role)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name',''), 'viewer');
  return new;
end;
$$;

create trigger on_auth_user_created
after insert on auth.users
for each row execute procedure public.handle_new_user();

-- Search index for common lookups.
create index chemicals_name_idx on public.chemicals using gin (to_tsvector('simple', preferred_name));
create index chemicals_cas_idx on public.chemicals(cas_number);
create index containers_active_idx on public.containers(is_active);
