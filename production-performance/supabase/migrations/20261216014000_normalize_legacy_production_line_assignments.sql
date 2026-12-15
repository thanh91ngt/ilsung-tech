create or replace function public.normalize_perf_line_name(input_name text)
returns text
language sql
immutable
parallel safe
as $$
  select regexp_replace(
    upper(trim(coalesce(input_name, ''))),
    '^LINE[[:space:]]*0*([0-9]+)$',
    'LINE ' || chr(92) || '1'
  );
$$;

drop policy if exists perf_lines_line_access on public.perf_lines;
create policy perf_lines_line_access on public.perf_lines
for all to authenticated
using (
  exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.approved = true
      and (
        p.role = 'admin'
        or exists (
          select 1 from public.perf_user_line_access pla
          where pla.user_id = (select auth.uid()) and pla.line_name = perf_lines.line_name
        )
        or exists (
          select 1 from public.user_line_access ula
          where ula.user_id = (select auth.uid())
            and public.normalize_perf_line_name(ula.line_name)
              = public.normalize_perf_line_name(perf_lines.line_name)
        )
      )
  )
)
with check (
  exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.approved = true
      and (
        p.role = 'admin'
        or exists (
          select 1 from public.perf_user_line_access pla
          where pla.user_id = (select auth.uid()) and pla.line_name = perf_lines.line_name
        )
        or exists (
          select 1 from public.user_line_access ula
          where ula.user_id = (select auth.uid())
            and public.normalize_perf_line_name(ula.line_name)
              = public.normalize_perf_line_name(perf_lines.line_name)
        )
      )
  )
);

drop policy if exists perf_checkpoints_line_access on public.perf_checkpoints;
create policy perf_checkpoints_line_access on public.perf_checkpoints
for all to authenticated
using (
  exists (
    select 1 from public.perf_lines pl
    join public.profiles p on p.id = (select auth.uid())
    where pl.id = perf_checkpoints.line_id and p.approved = true
      and (
        p.role = 'admin'
        or exists (
          select 1 from public.perf_user_line_access pla
          where pla.user_id = (select auth.uid()) and pla.line_name = pl.line_name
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
    select 1 from public.perf_lines pl
    join public.profiles p on p.id = (select auth.uid())
    where pl.id = perf_checkpoints.line_id and p.approved = true
      and (
        p.role = 'admin'
        or exists (
          select 1 from public.perf_user_line_access pla
          where pla.user_id = (select auth.uid()) and pla.line_name = pl.line_name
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
