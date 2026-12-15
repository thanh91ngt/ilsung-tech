-- Restrict Production Performance rows to each user's assigned Lines.
-- Admins retain access to every Line; unapproved users retain no access.
drop policy if exists perf_lines_approved_users on public.perf_lines;
create policy perf_lines_line_access on public.perf_lines
for all to authenticated
using (
  exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and p.approved = true
      and (
        p.role = 'admin'
        or exists (
          select 1 from public.user_line_access ula
          where ula.user_id = (select auth.uid())
            and ula.line_name = perf_lines.line_name
        )
      )
  )
)
with check (
  exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and p.approved = true
      and (
        p.role = 'admin'
        or exists (
          select 1 from public.user_line_access ula
          where ula.user_id = (select auth.uid())
            and ula.line_name = perf_lines.line_name
        )
      )
  )
);

drop policy if exists perf_checkpoints_approved_users on public.perf_checkpoints;
create policy perf_checkpoints_line_access on public.perf_checkpoints
for all to authenticated
using (
  exists (
    select 1
    from public.perf_lines pl
    join public.profiles p on p.id = (select auth.uid())
    where pl.id = perf_checkpoints.line_id
      and p.approved = true
      and (
        p.role = 'admin'
        or exists (
          select 1 from public.user_line_access ula
          where ula.user_id = (select auth.uid())
            and ula.line_name = pl.line_name
        )
      )
  )
)
with check (
  exists (
    select 1
    from public.perf_lines pl
    join public.profiles p on p.id = (select auth.uid())
    where pl.id = perf_checkpoints.line_id
      and p.approved = true
      and (
        p.role = 'admin'
        or exists (
          select 1 from public.user_line_access ula
          where ula.user_id = (select auth.uid())
            and ula.line_name = pl.line_name
        )
      )
  )
);
