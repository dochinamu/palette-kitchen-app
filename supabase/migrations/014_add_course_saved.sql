-- 014: 코스 화면에서 "이 코스로 할게요"를 누른 기록 (12/8)
-- 첫 끼 레시피에 고른 다음 끼니 이름(영상 id 포함)과 누른 시각을 남긴다.
-- 고른 끼니의 레시피는 그 끼니를 열 때 기존 담기 흐름으로 읽는다(이때 담기 횟수를 쓴다).

alter table public.recipes
  add column if not exists course_saved_at timestamptz,
  add column if not exists course_saved_menus jsonb;

-- 측정: 코스 제안을 본 사람(events course_view) 중 course_save가 있는 사람 수.
