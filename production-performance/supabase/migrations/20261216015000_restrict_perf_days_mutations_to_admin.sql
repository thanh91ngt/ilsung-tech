-- Approved users may read production day metadata and create a day for data entry.
-- Only Admin may update or delete a day; deleting a day cascades to its production history.
drop policy if exists perf_days_approved_users on public.perf_days;

create policy perf_days_approved_select
on public.perf_days
for select
to authenticated
using (
  exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.approved = true
  )
);

create policy perf_days_approved_insert
on public.perf_days
for insert
to authenticated
with check (
  exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.approved = true
  )
);

create policy perf_days_admin_update
on public.perf_days
for update
to authenticated
using (public.is_admin())
with check (public.is_admin());

create policy perf_days_admin_delete
on public.perf_days
for delete
to authenticated
using (public.is_admin());
