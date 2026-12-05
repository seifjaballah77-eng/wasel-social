alter table public.wasel_chat_people
  add column if not exists account_id uuid references auth.users(id) on delete cascade;
create index if not exists wasel_chat_people_account_id_idx on public.wasel_chat_people(account_id);

drop policy if exists "Wasel authenticated people read" on public.wasel_chat_people;
drop policy if exists "Wasel authenticated people insert own" on public.wasel_chat_people;
drop policy if exists "Wasel authenticated people update own" on public.wasel_chat_people;
drop policy if exists "Wasel authenticated people delete own" on public.wasel_chat_people;

create policy "Wasel authenticated people read" on public.wasel_chat_people
for select to authenticated
using (room_id='wasel-friends' and account_id is not null and coalesce((auth.jwt()->>'is_anonymous')::boolean,false)=false);
create policy "Wasel authenticated people insert own" on public.wasel_chat_people
for insert to authenticated
with check (room_id='wasel-friends' and user_id=(select auth.uid())::text and account_id=(select auth.uid()) and coalesce((auth.jwt()->>'is_anonymous')::boolean,false)=false);
create policy "Wasel authenticated people update own" on public.wasel_chat_people
for update to authenticated
using (user_id=(select auth.uid())::text and account_id=(select auth.uid()) and room_id='wasel-friends' and coalesce((auth.jwt()->>'is_anonymous')::boolean,false)=false)
with check (user_id=(select auth.uid())::text and account_id=(select auth.uid()) and room_id='wasel-friends' and coalesce((auth.jwt()->>'is_anonymous')::boolean,false)=false);
create policy "Wasel authenticated people delete own" on public.wasel_chat_people
for delete to authenticated
using (user_id=(select auth.uid())::text and account_id=(select auth.uid()) and room_id='wasel-friends' and coalesce((auth.jwt()->>'is_anonymous')::boolean,false)=false);

notify pgrst, 'reload schema';
