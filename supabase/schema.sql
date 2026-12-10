-- 임장노트 데이터베이스 설정
-- Supabase 대시보드 → SQL Editor → New query 에 이 파일 전체를 붙여넣고 Run 하세요.
-- 여러 번 실행해도 안전하도록 작성했습니다.
-- 친구와 지도 같이 보기는 이어서 friends.sql 을 실행하세요.

-- 1) 관심단지 + 임장 기록
create table if not exists public.complexes (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name        text not null default '새 관심단지',
  address     text,
  lat         double precision not null,
  lng         double precision not null,
  lawd_cd     text,                 -- 시군구 코드 5자리 (실거래가 조회)
  dong        text,                 -- 법정동 이름
  molit_name  text,                 -- 실거래 자료상의 단지명
  year        text,                 -- 준공연도
  households  text,                 -- 세대수
  fav         boolean not null default true,
  visited     boolean not null default false,
  visit_date  date,
  units       jsonb not null default '[]'::jsonb,   -- [{area, sale, jeon}] 억 원
  scores      jsonb not null default '{}'::jsonb,   -- {"교통":4, ...}
  memo        text not null default '',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists complexes_user_idx on public.complexes(user_id);

-- 2) 현장 사진 (파일은 Storage 'photos' 버킷, 여기엔 경로만)
create table if not exists public.photos (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  complex_id  uuid not null references public.complexes(id) on delete cascade,
  path        text not null,
  created_at  timestamptz not null default now()
);
create index if not exists photos_complex_idx on public.photos(complex_id);

-- 3) updated_at 자동 갱신
create or replace function public.touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;
drop trigger if exists complexes_touch on public.complexes;
create trigger complexes_touch before update on public.complexes
  for each row execute function public.touch_updated_at();

-- 4) 로그인한 사용자에게 표 사용 권한 부여
--    (최근 Supabase 프로젝트는 새 표에 권한을 자동으로 주지 않아 'permission denied'가 남)
grant usage on schema public to authenticated;
grant select, insert, update, delete on public.complexes to authenticated;
grant select, insert, update, delete on public.photos to authenticated;

-- 5) 행 단위 보안: 각자 자기 기록만 읽고 쓸 수 있음
alter table public.complexes enable row level security;
alter table public.photos enable row level security;

drop policy if exists "own complexes" on public.complexes;
create policy "own complexes" on public.complexes
  for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "own photos" on public.photos;
create policy "own photos" on public.photos
  for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- 6) 사진 저장소: 비공개 버킷, 경로 첫 폴더가 본인 user id 인 파일만 접근
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', false, 10485760, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

drop policy if exists "own photo files read" on storage.objects;
create policy "own photo files read" on storage.objects for select to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "own photo files write" on storage.objects;
create policy "own photo files write" on storage.objects for insert to authenticated
  with check (bucket_id = 'photos' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "own photo files delete" on storage.objects;
create policy "own photo files delete" on storage.objects for delete to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = auth.uid()::text);
