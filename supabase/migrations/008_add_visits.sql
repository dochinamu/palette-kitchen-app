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

-- 비회원으로 담다가 구글로 로그인하면 레시피를 옮기는 함수(007)에서 방문 기록도 같이 옮긴다.
-- 그래야 "어디서 와서 담았나"가 로그인한 사람도 한 사람으로 이어진다. 돌려주는 값은 그대로 옮긴 레시피 수.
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
  update public.folders set user_id = auth.uid() where user_id = v_anon;
  update public.recipes set user_id = auth.uid() where user_id = v_anon;
  get diagnostics v_moved = row_count;

  return v_moved;
end;
$$;

revoke all on function public.claim_merge_ticket(uuid) from public;
grant execute on function public.claim_merge_ticket(uuid) to authenticated;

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
-- 구글로 로그인한 사람은 방문 기록이 구글 계정 id로 옮겨져서, 위 표에서도 한 사람으로 잡힌다.
