-- Palette Kitchen Migration: recipes 요리 코스(이어 먹기) 컬럼 추가
-- Supabase SQL 편집기에 이 파일 전체를 붙여 넣어 실행해 주세요.

alter table public.recipes
  add column if not exists course_from uuid references public.recipes(id) on delete set null,
  add column if not exists course_suggestions jsonb,
  add column if not exists course_generated_at timestamptz;

create index if not exists recipes_user_id_course_generated_at_idx
  on public.recipes (user_id, course_generated_at);
