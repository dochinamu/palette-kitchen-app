-- 009: 머문 시간, 의미 있는 행동(events), 들어온 지역
--
-- 1. visits에 last_seen_at: 화면을 보는 동안 15초마다 touch_visit()으로 갱신한다.
--    머문 시간 = last_seen_at - created_at (대략, 15초 단위).
-- 2. visits에 country, region, city: Vercel이 알려 주는 지역만. IP 원본은 남기지 않는다.
-- 3. events: 가설과 발표에 쓰는 행동만 남긴다(모든 클릭이 아님).

alter table public.visits
  add column if not exists last_seen_at timestamptz,
  add column if not exists country text,
  add column if not exists region text,
  add column if not exists city text;

create or replace function public.touch_visit(p_visit uuid)
returns void
language sql
security definer
set search_path = public
as $$
  update public.visits
  set last_seen_at = now()
  where id = p_visit and user_id = auth.uid();
$$;

revoke all on function public.touch_visit(uuid) from public;
grant execute on function public.touch_visit(uuid) to authenticated;

create table if not exists public.events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  visit_id uuid,
  name text not null,
  props jsonb not null default '{}'::jsonb,
  path text,
  created_at timestamptz not null default now()
);

create index if not exists events_user_id_created_at_idx
  on public.events (user_id, created_at);
create index if not exists events_name_created_at_idx
  on public.events (name, created_at);

alter table public.events enable row level security;

drop policy if exists "Users can insert their own events" on public.events;
create policy "Users can insert their own events"
  on public.events
  for insert
  to authenticated
  with check (auth.uid() = user_id);

-- 구글로 로그인해 레시피를 옮길 때 방문 기록과 행동 기록도 같이 옮긴다(008의 함수를 다시 정의).
create or replace function public.claim_merge_ticket(p_ticket uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_anon uuid;
  v_is_anon boolean;
  v_moved integer := 0;
begin
  if auth.uid() is null then
    raise exception 'not signed in';
  end if;

  select anon_user_id into v_anon
  from public.account_merge_tickets
  where id = p_ticket
    and created_at > now() - interval '1 hour';

  delete from public.account_merge_tickets where id = p_ticket;

  if v_anon is null or v_anon = auth.uid() then
    return 0;
  end if;

  select is_anonymous into v_is_anon from auth.users where id = v_anon;
  if v_is_anon is not true then
    return 0;
  end if;

  update public.visits set user_id = auth.uid() where user_id = v_anon;
  update public.events set user_id = auth.uid() where user_id = v_anon;
  update public.folders set user_id = auth.uid() where user_id = v_anon;
  update public.recipes set user_id = auth.uid() where user_id = v_anon;
  get diagnostics v_moved = row_count;

  return v_moved;
end;
$$;

revoke all on function public.claim_merge_ticket(uuid) from public;
grant execute on function public.claim_merge_ticket(uuid) to authenticated;

-- 시간을 한국 시간으로 보고 싶으면 한 번만:
-- alter database postgres set timezone to 'Asia/Seoul';
--
-- 행동 이름(events.name)
--   page_view          화면 이동 (props.path)
--   example_menu       첫 화면 예시 메뉴 누름 (menu)
--   start              메뉴나 링크 넣고 시작 (kind: menu|link, text, how: typed|example|auto, where: home|sheet)
--   read_done          레시피 읽기 성공 (input, recipes, seconds)
--   read_error         레시피 읽기 실패 (input, error, seconds)
--   next_menus_start   "이 재료로 다른 메뉴 담기" 누름 (recipe_id, recipe)
--   next_menus_done    다음 끼니 메뉴 찾기 끝 (recipe_id, count, seconds) / next_menus_error
--   next_meal_pick     "이어 먹을 메뉴"의 담기 누름 (menu, parent_id)
--   next_meal_saved    그 다음 끼니가 담김 (menu, recipe_id, seconds) / next_meal_error
--   course_open        코스 보기 (from: detail|home, course_id)
--   recipe_open        홈 카드에서 레시피 열기 (from: all|course, recipe_id)
--   tab                전체/코스 탭 전환 (tab)
--   search             검색 (q, results) / search_import: 검색 결과 없을 때 "영상에서 찾아 담기"
--   video_play         레시피 상세에서 영상 재생 (recipe_id, embedded) / video_original: 원본 영상 보기
--   feedback           의견 보내기
--
-- 보는 법 (내 계정 id는 not in 안에 넣어서 뺀다)
--
-- 방문마다 머문 시간(초)과 지역
-- select created_at, utm_source, utm_content, country, city,
--        extract(epoch from coalesce(last_seen_at, created_at) - created_at)::int as seconds
-- from public.visits
-- where user_id not in ('00000000-0000-0000-0000-000000000000')
-- order by created_at desc;
--
-- 행동별로 몇 번, 몇 명
-- select name, count(*) as 횟수, count(distinct user_id) as 사람
-- from public.events
-- where user_id not in ('00000000-0000-0000-0000-000000000000')
-- group by name order by 사람 desc;
--
-- 한 사람이 한 일을 시간 순서로
-- select created_at, name, props, path
-- from public.events
-- where user_id = '여기에 user_id'
-- order by created_at;
