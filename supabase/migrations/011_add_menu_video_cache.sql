-- Palette Kitchen Migration: 메뉴 이름으로 찾은 영상 목록을 모두가 같이 쓰는 캐시
-- Supabase SQL 편집기에 이 파일 전체를 붙여 넣어 실행해 주세요.
--
-- 같은 메뉴(공백 빼고 소문자로 맞춘 이름)는 7일 동안 누가 찾든 같은 영상으로 간다.
-- 그래서 두 번째 사람부터는 youtube_read_cache(010)에 걸려 Gemini로 다시 읽지 않는다.
-- 넣고 읽는 건 서버만 한다(SUPABASE_SERVICE_ROLE_KEY). 정책이 없어서 앱 화면에서는 못 본다.

create table if not exists public.menu_video_cache (
  menu_key text primary key,
  videos jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.menu_video_cache enable row level security;

-- 어떤 메뉴가 어떤 영상으로 가는지:
-- select menu_key, videos->0->>'title' as first_video, updated_at from public.menu_video_cache order by updated_at desc;
-- 특정 메뉴를 다른 영상으로 다시 찾게 하려면 그 줄을 지운다:
-- delete from public.menu_video_cache where menu_key = '계란말이';
