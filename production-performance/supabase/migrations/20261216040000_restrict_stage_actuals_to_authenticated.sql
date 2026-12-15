-- Restrict production stage actual policies to signed-in users.
-- Row-level predicates still enforce approval and per-Line access.
drop policy if exists perf_stage_actuals_assigned_select on public.perf_stage_actuals;
create policy perf_stage_actuals_assigned_select on public.perf_stage_actuals
for select to authenticated using (
 exists (
  select 1 from public.perf_lines pl
  join public.profiles p on p.id=(select auth.uid())
  where pl.id=perf_stage_actuals.line_id and p.approved=true and (
   p.role='admin'
   or exists(select 1 from public.perf_user_line_access pla where pla.user_id=(select auth.uid()) and pla.line_name=pl.line_name)
   or exists(select 1 from public.user_line_access ula where ula.user_id=(select auth.uid()) and public.normalize_perf_line_name(ula.line_name)=public.normalize_perf_line_name(pl.line_name))
  )
 )
);
drop policy if exists perf_stage_actuals_assigned_insert on public.perf_stage_actuals;
create policy perf_stage_actuals_assigned_insert on public.perf_stage_actuals
for insert to authenticated with check (
 exists (
  select 1 from public.perf_lines pl
  join public.profiles p on p.id=(select auth.uid())
  where pl.id=perf_stage_actuals.line_id and p.approved=true and (
   p.role='admin'
   or exists(select 1 from public.perf_user_line_access pla where pla.user_id=(select auth.uid()) and pla.line_name=pl.line_name)
   or exists(select 1 from public.user_line_access ula where ula.user_id=(select auth.uid()) and public.normalize_perf_line_name(ula.line_name)=public.normalize_perf_line_name(pl.line_name))
  )
 )
);
drop policy if exists perf_stage_actuals_assigned_update on public.perf_stage_actuals;
create policy perf_stage_actuals_assigned_update on public.perf_stage_actuals
for update to authenticated using (
 exists (
  select 1 from public.perf_lines pl
  join public.profiles p on p.id=(select auth.uid())
  where pl.id=perf_stage_actuals.line_id and p.approved=true and (
   p.role='admin'
   or exists(select 1 from public.perf_user_line_access pla where pla.user_id=(select auth.uid()) and pla.line_name=pl.line_name)
   or exists(select 1 from public.user_line_access ula where ula.user_id=(select auth.uid()) and public.normalize_perf_line_name(ula.line_name)=public.normalize_perf_line_name(pl.line_name))
  )
 )
) with check (
 exists (
  select 1 from public.perf_lines pl
  join public.profiles p on p.id=(select auth.uid())
  where pl.id=perf_stage_actuals.line_id and p.approved=true and (
   p.role='admin'
   or exists(select 1 from public.perf_user_line_access pla where pla.user_id=(select auth.uid()) and pla.line_name=pl.line_name)
   or exists(select 1 from public.user_line_access ula where ula.user_id=(select auth.uid()) and public.normalize_perf_line_name(ula.line_name)=public.normalize_perf_line_name(pl.line_name))
  )
 )
);
drop policy if exists perf_stage_actuals_assigned_delete on public.perf_stage_actuals;
create policy perf_stage_actuals_assigned_delete on public.perf_stage_actuals
for delete to authenticated using (
 exists (
  select 1 from public.perf_lines pl
  join public.profiles p on p.id=(select auth.uid())
  where pl.id=perf_stage_actuals.line_id and p.approved=true and (
   p.role='admin'
   or exists(select 1 from public.perf_user_line_access pla where pla.user_id=(select auth.uid()) and pla.line_name=pl.line_name)
   or exists(select 1 from public.user_line_access ula where ula.user_id=(select auth.uid()) and public.normalize_perf_line_name(ula.line_name)=public.normalize_perf_line_name(pl.line_name))
  )
 )
);
