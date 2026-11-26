-- Palette Kitchen Migration: folders 테이블 생성 및 recipes.folder_id 추가
-- Supabase SQL 편집기에 이 파일 전체를 붙여 넣어 실행해 주세요.

-- 1. folders 테이블 생성
create table if not exists public.folders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null,
  created_at timestamptz not null default now()
);

create index if not exists folders_user_id_created_at_idx
  on public.folders (user_id, created_at desc);

-- 2. folders 행 수준 보안(RLS) 활성화 및 본인 행 전용 정책
alter table public.folders enable row level security;

drop policy if exists "Users can view their own folders" on public.folders;
create policy "Users can view their own folders"
  on public.folders
  for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users can insert their own folders" on public.folders;
create policy "Users can insert their own folders"
  on public.folders
  for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users can update their own folders" on public.folders;
create policy "Users can update their own folders"
  on public.folders
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete their own folders" on public.folders;
create policy "Users can delete their own folders"
  on public.folders
  for delete
  to authenticated
  using (auth.uid() = user_id);

-- 3. recipes 테이블에 folder_id 컬럼 추가 (폴더 삭제 시 null)
alter table public.recipes
  add column if not exists folder_id uuid references public.folders(id) on delete set null;

create index if not exists recipes_user_id_folder_id_idx
  on public.recipes (user_id, folder_id);
