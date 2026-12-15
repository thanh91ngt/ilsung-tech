-- Harden SECURITY DEFINER functions against search_path object shadowing.
-- Keep SECURITY DEFINER: these helpers are intentionally used by RLS policies.
alter function public.can_access_line(text) set search_path = pg_catalog, public;
alter function public.current_role() set search_path = pg_catalog, public;
alter function public.is_admin() set search_path = pg_catalog, public;
alter function public.handle_new_auth_user() set search_path = pg_catalog, public;
