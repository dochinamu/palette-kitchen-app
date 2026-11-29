-- 007: 비회원(익명)으로 담은 레시피를 로그인한 구글 계정으로 옮기기
--
-- 흐름
-- 1. 익명 상태에서 create_merge_ticket() 으로 표를 하나 받는다(표 id는 추측할 수 없는 uuid).
-- 2. 구글 계정으로 로그인한 뒤 claim_merge_ticket(표 id) 를 부르면
--    그 익명 계정의 레시피와 폴더를 지금 로그인한 계정으로 옮긴다.
-- 표는 1시간 안에, 한 번만 쓸 수 있다. 익명 계정의 것만 옮길 수 있다.

create table if not exists public.account_merge_tickets (
  id uuid primary key default gen_random_uuid(),
  anon_user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.account_merge_tickets enable row level security;
-- 정책을 두지 않아서 아래 함수로만 쓸 수 있다.

create or replace function public.create_merge_ticket()
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ticket uuid;
begin
  if auth.uid() is null then
    raise exception 'not signed in';
  end if;
  if coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) is not true then
    raise exception 'only anonymous users can create a merge ticket';
  end if;

  insert into public.account_merge_tickets (anon_user_id)
  values (auth.uid())
  returning id into v_ticket;

  return v_ticket;
end;
$$;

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

  update public.folders set user_id = auth.uid() where user_id = v_anon;
  update public.recipes set user_id = auth.uid() where user_id = v_anon;
  get diagnostics v_moved = row_count;

  return v_moved;
end;
$$;

revoke all on function public.create_merge_ticket() from public;
revoke all on function public.claim_merge_ticket(uuid) from public;
grant execute on function public.create_merge_ticket() to authenticated;
grant execute on function public.claim_merge_ticket(uuid) to authenticated;
