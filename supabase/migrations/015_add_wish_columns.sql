-- 015: "먹고 싶었던 걸, 제대로 먹는 한 끼" 방향 (12/18)
-- 담은 것이 음식인지 가게인지, 언제 먹기로 했는지(월급날, 시험 끝나면 같은 한마디),
-- 꺼내서 먹은 날과 어떻게 먹었는지(해 먹기, 시켜 먹기, 가서 먹기)를 남긴다.
-- 모두 비워 둘 수 있는 칸이라 이미 담긴 레시피는 그대로 "먹고 싶은 것"에 남는다.

alter table public.recipes
  add column if not exists kind text not null default 'food',
  add column if not exists wish_note text,
  add column if not exists eaten_at timestamptz,
  add column if not exists eaten_how text;

alter table public.recipes
  drop constraint if exists recipes_kind_check;
alter table public.recipes
  add constraint recipes_kind_check check (kind in ('food', 'place'));

alter table public.recipes
  drop constraint if exists recipes_eaten_how_check;
alter table public.recipes
  add constraint recipes_eaten_how_check
  check (eaten_how is null or eaten_how in ('cook', 'order', 'go'));
