-- Keep internal SECURITY DEFINER functions out of the public RPC surface.
-- The profile function is invoked by its auth.users trigger, not by clients.
-- The event-trigger function is invoked by PostgreSQL's DDL event trigger only.
revoke execute on function public.create_profile_for_new_user() from public, anon, authenticated;
revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
