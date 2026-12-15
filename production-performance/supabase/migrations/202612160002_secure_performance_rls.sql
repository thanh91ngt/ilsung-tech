-- Restrict app data to approved users in existing Manpower profiles.
drop policy if exists "perf_days_authenticated_all" on public.perf_days;
create policy "perf_days_approved_users" on public.perf_days for all to authenticated using (exists (select 1 from public.profiles p where p.id=(select auth.uid()) and p.approved=true)) with check (exists (select 1 from public.profiles p where p.id=(select auth.uid()) and p.approved=true));
drop policy if exists "perf_lines_authenticated_all" on public.perf_lines;
create policy "perf_lines_approved_users" on public.perf_lines for all to authenticated using (exists (select 1 from public.profiles p where p.id=(select auth.uid()) and p.approved=true)) with check (exists (select 1 from public.profiles p where p.id=(select auth.uid()) and p.approved=true));
drop policy if exists "perf_checkpoints_authenticated_all" on public.perf_checkpoints;
create policy "perf_checkpoints_approved_users" on public.perf_checkpoints for all to authenticated using (exists (select 1 from public.profiles p where p.id=(select auth.uid()) and p.approved=true)) with check (exists (select 1 from public.profiles p where p.id=(select auth.uid()) and p.approved=true));