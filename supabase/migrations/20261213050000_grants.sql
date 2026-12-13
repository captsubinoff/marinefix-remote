-- Explicit table and function permissions for signed-in users.
--
-- Newer Supabase projects no longer give the app's roles access to new tables
-- automatically. Without these grants the app cannot even read the signed-in
-- user's own profile. Row level security (in the first migration) still decides
-- WHICH rows each person sees; these grants only open the door to the tables.
-- Safe to run more than once.

grant usage on schema public to anon, authenticated, service_role;

-- read: every table (rows filtered by row level security)
grant select on all tables in schema public to authenticated;

-- direct writes the app makes (each also limited by a policy)
grant insert on public.messages to authenticated;
grant insert, update, delete on public.push_subscriptions to authenticated;
grant update (read_at) on public.notifications to authenticated;
grant update (email, phone) on public.profile_contacts to authenticated;
grant update on public.settings, public.companies, public.vessels, public.profiles to authenticated;

-- the server functions (edge functions) use the service role
grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;

-- workflow functions the app calls
grant execute on all functions in schema public to authenticated, service_role;
-- ...but never the internal helpers or the admin-only ones
revoke execute on function public._notify(uuid, public.cases, text) from authenticated;
revoke execute on function public._notify_role(public.app_role, public.cases, text) from authenticated;
revoke execute on function public._log(uuid, text, boolean) from authenticated;
revoke execute on function public._sys(uuid, text) from authenticated;
revoke execute on function public._case_for(uuid, public.app_role[], text[]) from authenticated;
revoke execute on function public.make_super_admin(text, text) from authenticated, service_role;
revoke execute on function public.create_expert_profile(uuid, text, public.case_category, text, text) from authenticated;
