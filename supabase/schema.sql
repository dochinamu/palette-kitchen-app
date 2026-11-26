-- Palette Kitchen: recipes table & Row Level Security (RLS)
--
-- 참고: 익명 로그인을 사용하려면 Supabase 대시보드에서
-- Authentication > Sign In / Providers > Anonymous Sign-Ins 옵션을 활성화해야 합니다.

create table if not exists public.recipes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  video_url text,
  video_id text,
  name text,
  start_seconds int,
  ingredients jsonb not null default '[]'::jsonb,
  steps jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists recipes_user_id_created_at_idx
  on public.recipes (user_id, created_at desc);

-- 행 수준 보안(RLS) 활성화
alter table public.recipes enable row level security;

-- 본인(user_id = auth.uid())의 행만 조회 가능
create policy "Users can view their own recipes"
  on public.recipes
  for select
  to authenticated
  using (auth.uid() = user_id);

-- 본인(user_id = auth.uid())의 행만 추가 가능
create policy "Users can insert their own recipes"
  on public.recipes
  for insert
  to authenticated
  with check (auth.uid() = user_id);

-- 본인(user_id = auth.uid())의 행만 수정 가능
create policy "Users can update their own recipes"
  on public.recipes
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 본인(user_id = auth.uid())의 행만 삭제 가능
create policy "Users can delete their own recipes"
  on public.recipes
  for delete
  to authenticated
  using (auth.uid() = user_id);
