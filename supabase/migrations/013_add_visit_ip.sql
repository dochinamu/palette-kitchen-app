-- 013: visits에 접속 IP 남기기 (12/6, Supabase에 apply_migration으로 이미 반영됨)
-- 같은 사람이 브라우저를 바꿔 다시 들어온 것과 봇 방문을 가려내려고 남긴다.
-- 앱 코드는 바꾸지 않는다. 브라우저가 visits에 insert할 때 PostgREST가 넘기는
-- 요청 헤더(x-forwarded-for)에서 데이터베이스가 직접 IP를 꺼내 넣는다.
-- 개인정보처리방침: 모은 날로부터 3개월이 지나면 지운다.
--   delete는 아래처럼 한다: update public.visits set ip = null where created_at < now() - interval '3 months';

alter table public.visits add column if not exists ip text;

create or replace function public.visits_set_ip()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  h json := nullif(current_setting('request.headers', true), '')::json;
begin
  if h is not null then
    new.ip := coalesce(
      nullif(trim(split_part(h->>'x-forwarded-for', ',', 1)), ''),
      nullif(h->>'cf-connecting-ip', ''),
      nullif(h->>'x-real-ip', '')
    );
  else
    new.ip := null;
  end if;
  return new;
end;
$$;

drop trigger if exists visits_set_ip on public.visits;
create trigger visits_set_ip
  before insert on public.visits
  for each row execute function public.visits_set_ip();
