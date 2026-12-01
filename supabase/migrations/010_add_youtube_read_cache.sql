-- Palette Kitchen Migration: 유튜브 영상 읽은 결과를 모두가 같이 쓰는 캐시
-- Supabase SQL 편집기에 이 파일 전체를 붙여 넣어 실행해 주세요.
--
-- 같은 영상을 다른 사람이 이미 읽었으면 Gemini로 다시 읽지 않고 이 표의 결과를 복사해 담는다.
-- 넣고 읽는 건 서버만 한다(Vercel 환경 변수 SUPABASE_SERVICE_ROLE_KEY).
-- RLS를 켜고 정책을 하나도 두지 않아서 앱 화면(익명 키)으로는 보지도 쓰지도 못한다.
-- 캐시에서 담아도 하루 5번 중 한 번으로 센다(imports 기록은 그대로 남긴다).

create table if not exists public.youtube_read_cache (
  video_id text primary key,
  recipes jsonb not null,
  hits int not null default 0,
  created_at timestamptz not null default now(),
  last_hit_at timestamptz
);

alter table public.youtube_read_cache enable row level security;

-- 결과가 이상한 영상은 지우면 다음 사람이 다시 읽는다.
-- delete from public.youtube_read_cache where video_id = '영상id';
--
-- 캐시가 얼마나 쓰였는지:
-- select video_id, jsonb_array_length(recipes) as recipes, hits, created_at, last_hit_at
-- from public.youtube_read_cache order by hits desc;
