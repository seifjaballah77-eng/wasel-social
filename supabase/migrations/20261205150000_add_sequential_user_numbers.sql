alter table public.wasel_chat_people
  add column if not exists user_number bigint generated always as identity;

create unique index if not exists wasel_chat_people_user_number_uidx
  on public.wasel_chat_people (user_number);

notify pgrst, 'reload schema';
