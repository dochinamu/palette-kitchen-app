-- Palette Kitchen Migration: recipes 테이블에 folder 컬럼 추가
-- Supabase SQL 편집기에 이 파일 전체를 붙여 넣어 실행해 주세요.

alter table public.recipes
  add column if not exists folder text;

create index if not exists recipes_user_id_folder_idx
  on public.recipes (user_id, folder);
