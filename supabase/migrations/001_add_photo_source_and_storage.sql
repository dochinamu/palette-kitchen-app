-- Palette Kitchen Migration: photo_url, source, updated_at 및 recipe-photos 스토리지 버킷
-- Supabase SQL 편집기에 이 파일 전체를 붙여 넣어 실행해 주세요.

-- 1. recipes 테이블 컬럼 추가 및 null 허용 설정
alter table public.recipes
  add column if not exists photo_url text,
  add column if not exists source text not null default 'youtube',
  add column if not exists updated_at timestamptz not null default now();

alter table public.recipes
  alter column video_url drop not null,
  alter column video_id drop not null;

alter table public.recipes
  drop constraint if exists recipes_source_check;

alter table public.recipes
  add constraint recipes_source_check
  check (source in ('youtube', 'image', 'manual'));

-- 2. 수정 시 updated_at 자동 갱신 트리거
create or replace function public.set_recipes_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_recipes_updated_at on public.recipes;

create trigger trg_recipes_updated_at
  before update on public.recipes
  for each row
  execute function public.set_recipes_updated_at();

-- 3. Storage 버킷 생성 (카드의 공개 URL 표시를 위해 public 버킷)
insert into storage.buckets (id, name, public)
values ('recipe-photos', 'recipe-photos', true)
on conflict (id) do update set public = true;

-- 4. Storage RLS 정책: 읽기는 공개 URL 허용, 쓰기/수정/삭제는 본인 user_id 폴더만 허용
drop policy if exists "Public can view recipe photos" on storage.objects;
create policy "Public can view recipe photos"
  on storage.objects
  for select
  to public
  using (bucket_id = 'recipe-photos');

drop policy if exists "Users can upload their own recipe photos" on storage.objects;
create policy "Users can upload their own recipe photos"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'recipe-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Users can update their own recipe photos" on storage.objects;
create policy "Users can update their own recipe photos"
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'recipe-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'recipe-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Users can delete their own recipe photos" on storage.objects;
create policy "Users can delete their own recipe photos"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'recipe-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
