grant select on public.perf_erp_hourly_output to authenticated;
create policy perf_erp_hourly_output_assigned_read
on public.perf_erp_hourly_output for select to authenticated
using (
  exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.approved = true
      and (
        p.role = 'admin' or public.is_viewer()
        or exists (select 1 from public.perf_user_line_access pla
          where pla.user_id = (select auth.uid()) and pla.line_name = perf_erp_hourly_output.line_name)
        or exists (select 1 from public.user_line_access ula
          where ula.user_id = (select auth.uid())
            and public.normalize_perf_line_name(ula.line_name) =
                public.normalize_perf_line_name(perf_erp_hourly_output.line_name))
      )
  )
);
