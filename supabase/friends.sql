-- 친구와 임장지도 같이 보기 (서로 보기만)
-- schema.sql 을 실행한 뒤, Supabase 대시보드 → SQL Editor → New query 에
-- 이 파일 전체를 붙여넣고 Run 하세요. 여러 번 실행해도 안전합니다.
--
-- 구조
--  · profiles    : 사람마다 이름(닉네임)과 6자리 공유 코드
--  · friendships : 연결된 친구 (A→B, B→A 두 줄로 저장 = 서로 보기)
--  · 친구 사이에는 상대의 단지·사진을 "읽기"만 가능. 쓰기·삭제 규칙은 그대로 본인만.

-- 1) 표
create table if not exists public.profiles (
  user_id     uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  nickname    text not null default '',
  share_code  text not null unique,
  created_at  timestamptz not null default now()
);

create table if not exists public.friendships (
  user_id     uuid not null references auth.users(id) on delete cascade,
  friend_id   uuid not null references auth.users(id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (user_id, friend_id),
  check (user_id <> friend_id)
);
create index if not exists friendships_friend_idx on public.friendships(friend_id);

-- 2) 함수
-- 헷갈리는 글자(0/O, 1/I/L)를 뺀 6자리 코드
create or replace function public.new_share_code() returns text
language plpgsql volatile set search_path = public as $$
declare
  abc text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  c text;
begin
  loop
    c := '';
    for i in 1..6 loop
      c := c || substr(abc, 1 + floor(random() * length(abc))::int, 1);
    end loop;
    exit when not exists (select 1 from public.profiles where share_code = c);
  end loop;
  return c;
end $$;

-- 내 프로필 (없으면 메일 앞부분을 이름으로 해서 만듦)
create or replace function public.my_profile() returns public.profiles
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  p public.profiles;
begin
  if me is null then raise exception '로그인이 필요해요'; end if;
  select * into p from public.profiles where user_id = me;
  if not found then
    insert into public.profiles (user_id, nickname, share_code)
    values (me, coalesce(split_part((select email from auth.users where id = me), '@', 1), ''), public.new_share_code())
    returning * into p;
  end if;
  return p;
end $$;

-- 친구 코드로 연결 (양방향)
create or replace function public.add_friend(code text) returns public.profiles
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  f public.profiles;
begin
  if me is null then raise exception '로그인이 필요해요'; end if;
  perform public.my_profile();
  select * into f from public.profiles where share_code = upper(btrim(code));
  if not found then raise exception '그 코드를 가진 사람을 찾지 못했어요'; end if;
  if f.user_id = me then raise exception '내 코드예요. 친구의 코드를 넣어 주세요'; end if;
  insert into public.friendships (user_id, friend_id)
  values (me, f.user_id), (f.user_id, me)
  on conflict do nothing;
  return f;
end $$;

-- 연결 끊기 (양쪽 모두 지움)
create or replace function public.remove_friend(fid uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from public.friendships
  where (user_id = auth.uid() and friend_id = fid)
     or (user_id = fid and friend_id = auth.uid());
end $$;

-- 공유 코드 새로 받기 (이미 연결된 친구는 그대로 유지)
create or replace function public.reset_share_code() returns public.profiles
language plpgsql security definer set search_path = public as $$
declare p public.profiles;
begin
  perform public.my_profile();
  update public.profiles set share_code = public.new_share_code()
  where user_id = auth.uid() returning * into p;
  return p;
end $$;

-- 이 사용자(owner)가 나와 연결된 친구인지
create or replace function public.is_friend(owner text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.friendships
    where user_id = auth.uid() and friend_id::text = owner
  );
$$;

-- 3) 권한
grant select on public.profiles to authenticated;
grant update (nickname) on public.profiles to authenticated;   -- 코드는 직접 못 바꿈
grant select on public.friendships to authenticated;
revoke execute on function public.new_share_code() from public, anon;
revoke execute on function public.my_profile() from public, anon;
revoke execute on function public.add_friend(text) from public, anon;
revoke execute on function public.remove_friend(uuid) from public, anon;
revoke execute on function public.reset_share_code() from public, anon;
revoke execute on function public.is_friend(text) from public, anon;
grant execute on function public.my_profile() to authenticated;
grant execute on function public.add_friend(text) to authenticated;
grant execute on function public.remove_friend(uuid) to authenticated;
grant execute on function public.reset_share_code() to authenticated;
grant execute on function public.is_friend(text) to authenticated;

-- 4) 행 단위 보안
alter table public.profiles enable row level security;
alter table public.friendships enable row level security;

drop policy if exists "me and friends profiles" on public.profiles;
create policy "me and friends profiles" on public.profiles for select to authenticated
  using (user_id = auth.uid() or public.is_friend(user_id::text));

drop policy if exists "own profile update" on public.profiles;
create policy "own profile update" on public.profiles for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "own friendships" on public.friendships;
create policy "own friendships" on public.friendships for select to authenticated
  using (user_id = auth.uid());

-- 친구의 단지·사진 기록은 읽기만
drop policy if exists "friends read complexes" on public.complexes;
create policy "friends read complexes" on public.complexes for select to authenticated
  using (public.is_friend(user_id::text));

drop policy if exists "friends read photos" on public.photos;
create policy "friends read photos" on public.photos for select to authenticated
  using (public.is_friend(user_id::text));

-- 친구의 사진 파일도 읽기만 (경로 첫 폴더 = 주인 user id)
drop policy if exists "friend photo files read" on storage.objects;
create policy "friend photo files read" on storage.objects for select to authenticated
  using (bucket_id = 'photos' and public.is_friend((storage.foldername(name))[1]));
