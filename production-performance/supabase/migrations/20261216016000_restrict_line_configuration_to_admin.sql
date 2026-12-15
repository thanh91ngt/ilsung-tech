-- Restrict Line configuration to Admin while allowing assigned Users
-- to read Lines and enter checkpoint production actuals.
-- This migration mirrors the policies already applied to Supabase.

drop policy if exists perf_lines_approved_all on public.perf_lines;
drop policy if exists perf_lines_assigned_read on public.perf_lines;
drop policy if exists perf_lines_admin_insert on public.perf_lines;
drop policy if exists perf_lines_admin_update on public.perf_lines;
drop policy if exists perf_lines_admin_delete on public.perf_lines;

create policy perf_lines_assigned_read
on public.perf_lines
for select
to authenticated
using (
  exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.approved = true
  )
  and (
    public.is_admin()
    or exists (
      select 1 from public.perf_user_line_access pla
      where pla.user_id = (select auth.uid())
        and pla.line_name = perf_lines.line_name
    )
    or exists (
      select 1 from public.user_line_access ula
      where ula.user_id = (select auth.uid())
        and public.normalize_perf_line_name(ula.line_name)
            = public.normalize_perf_line_name(perf_lines.line_name)
    )
  )
);

create policy perf_lines_admin_insert
on public.perf_lines
for insert
to authenticated
with check (public.is_admin());

create policy perf_lines_admin_update
on public.perf_lines
for update
to authenticated
using (public.is_admin())
with check (public.is_admin());

create policy perf_lines_admin_delete
on public.perf_lines
for delete
to authenticated
using (public.is_admin());

drop policy if exists perf_checkpoints_assigned_read on public.perf_checkpoints;
drop policy if exists perf_checkpoints_assigned_insert on public.perf_checkpoints;
drop policy if exists perf_checkpoints_assigned_update on public.perf_checkpoints;
drop policy if exists perf_checkpoints_admin_delete on public.perf_checkpoints;

create policy perf_checkpoints_assigned_read
on public.perf_checkpoints
for select
to authenticated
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
          select 1 from public.perf_user_line_access pla
          where pla.user_id = (select auth.uid())
            and pla.line_name = pl.line_name
        )
        or exists (
          select 1 from public.user_line_access ula
          where ula.user_id = (select auth.uid())
            and public.normalize_perf_line_name(ula.line_name)
                = public.normalize_perf_line_name(pl.line_name)
        )
      )
  )
);

create policy perf_checkpoints_assigned_insert
on public.perf_checkpoints
for insert
to authenticated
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
          select 1 from public.perf_user_line_access pla
          where pla.user_id = (select auth.uid())
            and pla.line_name = pl.line_name
        )
        or exists (
          select 1 from public.user_line_access ula
          where ula.user_id = (select auth.uid())
            and public.normalize_perf_line_name(ula.line_name)
                = public.normalize_perf_line_name(pl.line_name)
        )
      )
  )
);

create policy perf_checkpoints_assigned_update
on public.perf_checkpoints
for update
to authenticated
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
          select 1 from public.perf_user_line_access pla
          where pla.user_id = (select auth.uid())
            and pla.line_name = pl.line_name
        )
        or exists (
          select 1 from public.user_line_access ula
          where ula.user_id = (select auth.uid())
            and public.normalize_perf_line_name(ula.line_name)
                = public.normalize_perf_line_name(pl.line_name)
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
          select 1 from public.perf_user_line_access pla
          where pla.user_id = (select auth.uid())
            and pla.line_name = pl.line_name
        )
        or exists (
          select 1 from public.user_line_access ula
          where ula.user_id = (select auth.uid())
            and public.normalize_perf_line_name(ula.line_name)
                = public.normalize_perf_line_name(pl.line_name)
        )
      )
  )
);

create policy perf_checkpoints_admin_delete
on public.perf_checkpoints
for delete
to authenticated
using (public.is_admin());
