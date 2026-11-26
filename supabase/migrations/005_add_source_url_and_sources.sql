-- Palette Kitchen Migration: recipes.source_url 추가 및 source 값 확장
-- Supabase SQL 편집기에 이 파일 전체를 붙여 넣어 실행해 주세요.

alter table public.recipes
  add column if not exists source_url text;

update public.recipes
set source_url = video_url
where source_url is null and video_url is not null;

alter table public.recipes
  drop constraint if exists recipes_source_check;

alter table public.recipes
  add constraint recipes_source_check
  check (source in ('youtube', 'image', 'manual', 'web', 'instagram', 'tiktok', 'text'));

create index if not exists recipes_user_id_source_url_idx
  on public.recipes (user_id, source_url);
