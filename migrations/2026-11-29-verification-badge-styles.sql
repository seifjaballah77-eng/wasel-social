-- Verification badge styles (gold / blue)
-- Applied to Supabase project qlcrvffejuscbftjotmp.
alter table public.wasel_user_verifications
  add column if not exists badge_type text not null default 'blue';
alter table public.wasel_chat_people
  add column if not exists badge_type text not null default 'blue';
do $$ begin
  if not exists (select 1 from pg_constraint where conname='wasel_user_verifications_badge_type_check') then
    alter table public.wasel_user_verifications add constraint wasel_user_verifications_badge_type_check check (badge_type in ('gold','blue'));
  end if;
  if not exists (select 1 from pg_constraint where conname='wasel_chat_people_badge_type_check') then
    alter table public.wasel_chat_people add constraint wasel_chat_people_badge_type_check check (badge_type in ('gold','blue'));
  end if;
end $$;
