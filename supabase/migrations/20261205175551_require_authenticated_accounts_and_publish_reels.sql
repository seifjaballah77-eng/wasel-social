alter table public.profiles
  add column if not exists bio text not null default '',
  add column if not exists avatar_url text;

create table if not exists public.reels (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references auth.users(id) on delete cascade,
  caption text not null default '' check (char_length(caption) <= 2200),
  video_path text not null unique,
  created_at timestamptz not null default now()
);
create index if not exists reels_created_at_idx on public.reels(created_at desc);
create index if not exists reels_author_id_idx on public.reels(author_id,created_at desc);

create table if not exists public.reel_likes (
  reel_id uuid not null references public.reels(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (reel_id,user_id)
);
create index if not exists reel_likes_user_id_idx on public.reel_likes(user_id);

create table if not exists public.reel_comments (
  id uuid primary key default gen_random_uuid(),
  reel_id uuid not null references public.reels(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 1000),
  created_at timestamptz not null default now()
);
create index if not exists reel_comments_reel_created_idx on public.reel_comments(reel_id,created_at desc);

alter table public.reels enable row level security;
alter table public.reel_likes enable row level security;
alter table public.reel_comments enable row level security;

drop policy if exists "authenticated users read reels" on public.reels;
create policy "authenticated users read reels" on public.reels for select to authenticated
using (coalesce((auth.jwt()->>'is_anonymous')::boolean,false)=false);
drop policy if exists "users publish own reels" on public.reels;
create policy "users publish own reels" on public.reels for insert to authenticated
with check (author_id=(select auth.uid()) and coalesce((auth.jwt()->>'is_anonymous')::boolean,false)=false);
drop policy if exists "authors delete own reels" on public.reels;
create policy "authors delete own reels" on public.reels for delete to authenticated
using (author_id=(select auth.uid()) and coalesce((auth.jwt()->>'is_anonymous')::boolean,false)=false);

drop policy if exists "authenticated users read reel likes" on public.reel_likes;
create policy "authenticated users read reel likes" on public.reel_likes for select to authenticated
using (coalesce((auth.jwt()->>'is_anonymous')::boolean,false)=false);
drop policy if exists "users like reels as themselves" on public.reel_likes;
create policy "users like reels as themselves" on public.reel_likes for insert to authenticated
with check (user_id=(select auth.uid()) and coalesce((auth.jwt()->>'is_anonymous')::boolean,false)=false);
drop policy if exists "users remove own reel likes" on public.reel_likes;
create policy "users remove own reel likes" on public.reel_likes for delete to authenticated
using (user_id=(select auth.uid()) and coalesce((auth.jwt()->>'is_anonymous')::boolean,false)=false);

drop policy if exists "authenticated users read reel comments" on public.reel_comments;
create policy "authenticated users read reel comments" on public.reel_comments for select to authenticated
using (coalesce((auth.jwt()->>'is_anonymous')::boolean,false)=false);
drop policy if exists "users comment as themselves" on public.reel_comments;
create policy "users comment as themselves" on public.reel_comments for insert to authenticated
with check (user_id=(select auth.uid()) and coalesce((auth.jwt()->>'is_anonymous')::boolean,false)=false);
drop policy if exists "users delete own reel comments" on public.reel_comments;
create policy "users delete own reel comments" on public.reel_comments for delete to authenticated
using (user_id=(select auth.uid()) and coalesce((auth.jwt()->>'is_anonymous')::boolean,false)=false);

grant select,insert,delete on public.reels to authenticated;
grant select,insert,delete on public.reel_likes to authenticated;
grant select,insert,delete on public.reel_comments to authenticated;
grant select,insert,update on public.profiles to authenticated;

insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('reels','reels',true,15728640,array['video/mp4','video/webm','video/quicktime'])
on conflict (id) do update set public=excluded.public,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;

drop policy if exists "authenticated users upload own reels" on storage.objects;
create policy "authenticated users upload own reels" on storage.objects for insert to authenticated
with check (bucket_id='reels' and (storage.foldername(name))[1]=(select auth.uid())::text and coalesce((auth.jwt()->>'is_anonymous')::boolean,false)=false);
drop policy if exists "authenticated users delete own reels" on storage.objects;
create policy "authenticated users delete own reels" on storage.objects for delete to authenticated
using (bucket_id='reels' and (storage.foldername(name))[1]=(select auth.uid())::text and coalesce((auth.jwt()->>'is_anonymous')::boolean,false)=false);

drop policy if exists "Wasel public people read" on public.wasel_chat_people;
drop policy if exists "Wasel public people insert" on public.wasel_chat_people;
drop policy if exists "Wasel public people update" on public.wasel_chat_people;
drop policy if exists "Wasel public people delete" on public.wasel_chat_people;
drop policy if exists "Wasel authenticated people read" on public.wasel_chat_people;
drop policy if exists "Wasel authenticated people insert own" on public.wasel_chat_people;
drop policy if exists "Wasel authenticated people update own" on public.wasel_chat_people;
drop policy if exists "Wasel authenticated people delete own" on public.wasel_chat_people;

create policy "Wasel authenticated people read" on public.wasel_chat_people for select to authenticated
using (room_id='wasel-friends' and coalesce((auth.jwt()->>'is_anonymous')::boolean,false)=false);
create policy "Wasel authenticated people insert own" on public.wasel_chat_people for insert to authenticated
with check (room_id='wasel-friends' and user_id=(select auth.uid())::text and coalesce((auth.jwt()->>'is_anonymous')::boolean,false)=false);
create policy "Wasel authenticated people update own" on public.wasel_chat_people for update to authenticated
using (user_id=(select auth.uid())::text and room_id='wasel-friends' and coalesce((auth.jwt()->>'is_anonymous')::boolean,false)=false)
with check (user_id=(select auth.uid())::text and room_id='wasel-friends' and coalesce((auth.jwt()->>'is_anonymous')::boolean,false)=false);
create policy "Wasel authenticated people delete own" on public.wasel_chat_people for delete to authenticated
using (user_id=(select auth.uid())::text and room_id='wasel-friends' and coalesce((auth.jwt()->>'is_anonymous')::boolean,false)=false);

drop policy if exists "Wasel public messages read" on public.wasel_chat_messages;
drop policy if exists "Wasel public messages insert" on public.wasel_chat_messages;
drop policy if exists "Wasel public messages update" on public.wasel_chat_messages;
drop policy if exists "Wasel authenticated messages read own" on public.wasel_chat_messages;
drop policy if exists "Wasel authenticated messages insert own" on public.wasel_chat_messages;
drop policy if exists "Wasel authenticated messages update participants" on public.wasel_chat_messages;
drop policy if exists "Wasel authenticated messages delete own" on public.wasel_chat_messages;

create policy "Wasel authenticated messages read own" on public.wasel_chat_messages for select to authenticated
using (room_id='wasel-friends' and (sender_id=(select auth.uid())::text or recipient_id=(select auth.uid())::text) and coalesce((auth.jwt()->>'is_anonymous')::boolean,false)=false);
create policy "Wasel authenticated messages insert own" on public.wasel_chat_messages for insert to authenticated
with check (room_id='wasel-friends' and sender_id=(select auth.uid())::text and coalesce((auth.jwt()->>'is_anonymous')::boolean,false)=false);
create policy "Wasel authenticated messages update participants" on public.wasel_chat_messages for update to authenticated
using (room_id='wasel-friends' and (sender_id=(select auth.uid())::text or recipient_id=(select auth.uid())::text) and coalesce((auth.jwt()->>'is_anonymous')::boolean,false)=false)
with check (room_id='wasel-friends' and (sender_id=(select auth.uid())::text or recipient_id=(select auth.uid())::text) and coalesce((auth.jwt()->>'is_anonymous')::boolean,false)=false);
create policy "Wasel authenticated messages delete own" on public.wasel_chat_messages for delete to authenticated
using (room_id='wasel-friends' and sender_id=(select auth.uid())::text and coalesce((auth.jwt()->>'is_anonymous')::boolean,false)=false);

notify pgrst, 'reload schema';
