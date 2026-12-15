drop policy if exists perf_stage_actuals_assigned_delete on public.perf_stage_actuals;
create policy perf_stage_actuals_assigned_delete on public.perf_stage_actuals
for delete using (
 exists (
  select 1
  from public.perf_lines pl
  join public.profiles p on p.id=auth.uid()
  where pl.id=perf_stage_actuals.line_id
    and p.approved=true
    and (
      p.role='admin'
      or exists(select 1 from public.perf_user_line_access pla where pla.user_id=auth.uid() and pla.line_name=pl.line_name)
      or exists(select 1 from public.user_line_access ula where ula.user_id=auth.uid() and public.normalize_perf_line_name(ula.line_name)=public.normalize_perf_line_name(pl.line_name))
    )
 )
);
