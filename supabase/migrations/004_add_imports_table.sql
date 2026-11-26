-- Palette Kitchen Migration: imports 테이블 생성 (가져오기 기록 및 일일 10회 제한)
-- Supabase SQL 편집기에 이 파일 전체를 붙여 넣어 실행해 주세요.

create table if not exists public.imports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  source text not null check (source in ('youtube', 'image', 'web', 'instagram', 'tiktok', 'text')),
  input text not null,
  recipe_count int not null default 0,
  ok boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists imports_user_id_created_at_idx
  on public.imports (user_id, created_at desc);

alter table public.imports enable row level security;

drop policy if exists "Users can view their own imports" on public.imports;
create policy "Users can view their own imports"
  on public.imports
  for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users can insert their own imports" on public.imports;
create policy "Users can insert their own imports"
  on public.imports
  for insert
  to authenticated
  with check (auth.uid() = user_id);
