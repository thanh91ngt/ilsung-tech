-- Dedicated assignment table for Production Performance; do not mix with other app modules.
create table if not exists public.perf_user_line_access (
  user_id uuid not null references public.profiles(id) on delete cascade,
  line_name text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, line_name)
);
alter table public.perf_user_line_access enable row level security;

drop policy if exists perf_line_access_self_admin_read on public.perf_user_line_access;
create policy perf_line_access_self_admin_read
on public.perf_user_line_access for select to authenticated
using (user_id = (select auth.uid()) or public.is_admin());

drop policy if exists perf_line_access_admin_manage on public.perf_user_line_access;
create policy perf_line_access_admin_manage
on public.perf_user_line_access for all to authenticated
using (public.is_admin())
with check (public.is_admin());

grant select, insert, update, delete on public.perf_user_line_access to authenticated;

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
            and regexp_replace(upper(trim(ula.line_name)), '^LINE\s*0*([0-9]+)$', 'LINE \1')
              = regexp_replace(upper(trim(perf_lines.line_name)), '^LINE\s*0*([0-9]+)$', 'LINE \1')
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
            and regexp_replace(upper(trim(ula.line_name)), '^LINE\s*0*([0-9]+)$', 'LINE \1')
              = regexp_replace(upper(trim(perf_lines.line_name)), '^LINE\s*0*([0-9]+)$', 'LINE \1')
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
            and regexp_replace(upper(trim(ula.line_name)), '^LINE\s*0*([0-9]+)$', 'LINE \1')
              = regexp_replace(upper(trim(pl.line_name)), '^LINE\s*0*([0-9]+)$', 'LINE \1')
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
            and regexp_replace(upper(trim(ula.line_name)), '^LINE\s*0*([0-9]+)$', 'LINE \1')
              = regexp_replace(upper(trim(pl.line_name)), '^LINE\s*0*([0-9]+)$', 'LINE \1')
        )
      )
  )
);
