-- Harden exposed helper functions.
-- Authorization helpers remain callable by authenticated users because RLS uses them.
-- The auth trigger function is not an RPC endpoint and needs no client EXECUTE grant.
alter function public.normalize_perf_line_name(text) set search_path = pg_catalog, public;

revoke execute on function public.can_access_line(text) from public, anon;
grant execute on function public.can_access_line(text) to authenticated;

revoke execute on function public.current_role() from public, anon;
grant execute on function public.current_role() to authenticated;

revoke execute on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

revoke execute on function public.handle_new_auth_user() from public, anon, authenticated;
