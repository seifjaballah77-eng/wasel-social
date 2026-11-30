-- Globally hide selected user profiles from every public people list.
alter table public.wasel_chat_people add column if not exists is_hidden boolean not null default false;
create index if not exists wasel_chat_people_visible_idx on public.wasel_chat_people(room_id,is_hidden,last_seen desc);
notify pgrst, 'reload schema';
