-- 012: 초대 링크로 들어온 사람에게 하루 담기 한도를 늘리거나 없애 주기
--
-- 흐름
-- 1. 메일 링크에 ?invite=코드 를 붙여 보낸다.
-- 2. 앱이 그 코드를 기기에 저장해 두고, 구글 계정으로 로그인돼 있을 때마다 redeem_invite(코드) 를 부른다.
-- 3. 코드가 살아 있으면 지금 계정에 user_perks 한 줄이 생기고, 그 기간 동안 하루 담기 한도가 그 숫자가 된다.
--    daily_import_limit 이 null 이면 그 기간 동안 제한이 없다.
-- 익명 계정은 받을 수 없다(혜택은 구글 계정으로 계속한 사람에게만). 같은 계정은 몇 번 불러도 한 번만 센다.
-- Supabase SQL 편집기에 이 파일 전체를 붙여 넣어 실행해 주세요.

create table if not exists public.invite_codes (
  code text primary key,
  daily_import_limit int,
  perk_expires_at timestamptz not null,
  max_uses int not null default 20,
  uses int not null default 0,
  created_at timestamptz not null default now()
);

alter table public.invite_codes enable row level security;
-- 정책을 두지 않아서 아래 함수로만 읽고 쓸 수 있다.

create table if not exists public.user_perks (
  user_id uuid primary key references auth.users(id) on delete cascade,
  daily_import_limit int,
  expires_at timestamptz not null,
  code text references public.invite_codes(code) on delete set null,
  created_at timestamptz not null default now()
);

alter table public.user_perks enable row level security;

drop policy if exists "Users can view their own perks" on public.user_perks;
create policy "Users can view their own perks"
  on public.user_perks
  for select
  to authenticated
  using (auth.uid() = user_id);

create or replace function public.redeem_invite(p_code text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_code public.invite_codes%rowtype;
begin
  if auth.uid() is null then
    raise exception 'not signed in';
  end if;
  if coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then
    raise exception 'google sign-in required';
  end if;

  select * into v_code
  from public.invite_codes
  where code = p_code
  for update;

  if not found or v_code.perk_expires_at <= now() then
    return false;
  end if;

  if exists (select 1 from public.user_perks where user_id = auth.uid()) then
    return true;
  end if;

  if v_code.uses >= v_code.max_uses then
    return false;
  end if;

  insert into public.user_perks (user_id, daily_import_limit, expires_at, code)
  values (auth.uid(), v_code.daily_import_limit, v_code.perk_expires_at, v_code.code);

  update public.invite_codes set uses = uses + 1 where code = p_code;

  return true;
end;
$$;

revoke all on function public.redeem_invite(text) from public;
grant execute on function public.redeem_invite(text) to authenticated;

-- 사전 신청자 7명용: 2027-01-03(한국 시간)까지 담기 제한 없음.
-- 한 사람이 구글 계정을 여러 개 쓸 수도 있어서 넉넉히 20번까지.
insert into public.invite_codes (code, daily_import_limit, perk_expires_at, max_uses)
values ('early-w6xy9w', null, '2027-01-04T00:00:00+09:00', 20)
on conflict (code) do nothing;
