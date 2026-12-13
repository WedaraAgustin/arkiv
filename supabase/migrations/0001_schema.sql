-- ARKIV schema (mencerminkan schema yang sudah ada di Supabase).
-- Idempotent sebisa mungkin: aman dijalankan ulang di project yang sama.

create extension if not exists pgcrypto;

create table if not exists public.ships (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  flag text,
  type text,
  created_at timestamptz not null default now()
);

create table if not exists public.crew (
  id uuid primary key default gen_random_uuid(),
  ship_id uuid not null references public.ships(id) on delete cascade,
  name text not null,
  jabatan text,
  nik text,
  created_at timestamptz not null default now()
);

create table if not exists public.documents (
  id uuid primary key default gen_random_uuid(),
  crew_id uuid not null references public.crew(id) on delete cascade,
  jenis text not null,
  nomor text,
  penerbit text,
  terbit date,
  berlaku date not null,
  ket text,
  sumber text,
  created_at timestamptz not null default now()
);

create index if not exists crew_ship_id_idx on public.crew (ship_id);
create index if not exists documents_crew_id_idx on public.documents (crew_id);
create index if not exists documents_berlaku_idx on public.documents (berlaku);

alter table public.ships enable row level security;
alter table public.crew enable row level security;
alter table public.documents enable row level security;

-- Hanya user login (Supabase Auth) yang boleh akses. Anon tidak dapat apa-apa.
-- API routes tetap memverifikasi token di server sebelum memakai service key.
drop policy if exists "admin full access ships" on public.ships;
create policy "admin full access ships" on public.ships
  for all to authenticated using (true) with check (true);

drop policy if exists "admin full access crew" on public.crew;
create policy "admin full access crew" on public.crew
  for all to authenticated using (true) with check (true);

drop policy if exists "admin full access documents" on public.documents;
create policy "admin full access documents" on public.documents
  for all to authenticated using (true) with check (true);
