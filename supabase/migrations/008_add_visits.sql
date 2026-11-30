-- 008: 방문 기록(어디서 왔는지)
--
-- 브라우저 탭마다 처음 열 때 한 번, 그 익명(또는 로그인) 사용자 id와 주소의 UTM, 들어오기 전 페이지를 남긴다.
-- 사용자는 쓰기만 할 수 있고 읽을 수 없다. 보는 건 Supabase SQL Editor에서.

create table if not exists public.visits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  utm_source text,
  utm_medium text,
  utm_campaign text,
  utm_content text,
  referrer text,
  path text,
  created_at timestamptz not null default now()
);

create index if not exists visits_user_id_created_at_idx
  on public.visits (user_id, created_at);

alter table public.visits enable row level security;

drop policy if exists "Users can insert their own visits" on public.visits;
create policy "Users can insert their own visits"
  on public.visits
  for insert
  to authenticated
  with check (auth.uid() = user_id);

-- 보는 법 (SQL Editor에서 실행, 내 계정 id는 not in 안에 넣어서 뺀다)
--
-- 경로별로: 처음 들어온 경로 기준 방문자 수, 레시피를 담은 사람, "이 재료로 다른 메뉴 담기"를 누른 사람,
-- 다음 끼니까지 담은 사람.
--
-- with first_touch as (
--   select distinct on (user_id) user_id,
--          coalesce(utm_source, '(없음)') as src,
--          coalesce(utm_content, '') as content
--   from public.visits
--   where created_at >= '2026-12-01'
--     and user_id not in ('00000000-0000-0000-0000-000000000000')
--   order by user_id, created_at
-- )
-- select src, content,
--   count(*) as 방문자,
--   count(*) filter (where exists (select 1 from public.recipes r where r.user_id = f.user_id)) as 담은_사람,
--   count(*) filter (where exists (select 1 from public.recipes r where r.user_id = f.user_id and r.course_generated_at is not null)) as 다른메뉴_찾은_사람,
--   count(*) filter (where exists (select 1 from public.recipes r where r.user_id = f.user_id and r.course_from is not null)) as 다음끼니_담은_사람
-- from first_touch f
-- group by 1, 2
-- order by 방문자 desc;
--
-- 주의: 비회원으로 담다가 구글로 로그인하면 레시피는 구글 계정으로 옮겨지고 방문 기록은 익명 id에 남는다.
-- 그런 사람은 위 표에서 "담은 사람"으로 안 잡힐 수 있다(로그인한 사람이 적어서 크게 어긋나지는 않는다).
