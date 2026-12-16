-- Daily manpower and overtime standards/actuals per production line.
create table if not exists public.perf_manpower (
 id uuid primary key default gen_random_uuid(),
 line_id uuid not null unique references public.perf_lines(id) on delete cascade,
 standard_employee integer not null default 0 check (standard_employee>=0),
 standard_leader integer not null default 0 check (standard_leader>=0),
 standard_support integer not null default 0 check (standard_support>=0),
 actual_employee integer not null default 0 check (actual_employee>=0),
 actual_leader integer not null default 0 check (actual_leader>=0),
 actual_support integer not null default 0 check (actual_support>=0),
 note text not null default '',
 updated_at timestamptz not null default now()
);
create table if not exists public.perf_ot_daily (
 id uuid primary key default gen_random_uuid(),
 line_id uuid not null unique references public.perf_lines(id) on delete cascade,
 standard_1 numeric(8,2) not null default 0 check (standard_1>=0), actual_1 numeric(8,2) not null default 0 check (actual_1>=0),
 standard_2 numeric(8,2) not null default 0 check (standard_2>=0), actual_2 numeric(8,2) not null default 0 check (actual_2>=0),
 standard_25 numeric(8,2) not null default 0 check (standard_25>=0), actual_25 numeric(8,2) not null default 0 check (actual_25>=0),
 standard_3 numeric(8,2) not null default 0 check (standard_3>=0), actual_3 numeric(8,2) not null default 0 check (actual_3>=0),
 standard_35 numeric(8,2) not null default 0 check (standard_35>=0), actual_35 numeric(8,2) not null default 0 check (actual_35>=0),
 standard_hours numeric(9,2) not null default 0 check (standard_hours>=0),
 actual_hours numeric(9,2) not null default 0 check (actual_hours>=0),
 note text not null default '', updated_at timestamptz not null default now()
);
create or replace function public.guard_perf_resource_standards()
returns trigger language plpgsql set search_path=pg_catalog,public as $$
begin
 if public.current_role()='viewer' then raise exception 'Viewer chỉ được xem dữ liệu, không được chỉnh sửa.'; end if;
 if not public.is_admin() then
  if tg_op='INSERT' then
   if tg_table_name='perf_manpower' and (new.standard_employee<>0 or new.standard_leader<>0 or new.standard_support<>0) then raise exception 'Chỉ Admin được thiết lập tiêu chuẩn nhân lực.';
   elsif tg_table_name='perf_ot_daily' and (new.standard_1<>0 or new.standard_2<>0 or new.standard_25<>0 or new.standard_3<>0 or new.standard_35<>0 or new.standard_hours<>0) then raise exception 'Chỉ Admin được thiết lập tiêu chuẩn OT.'; end if;
  elsif tg_table_name='perf_manpower' then
   if new.standard_employee is distinct from old.standard_employee or new.standard_leader is distinct from old.standard_leader or new.standard_support is distinct from old.standard_support then raise exception 'Chỉ Admin được sửa tiêu chuẩn nhân lực.'; end if;
  elsif tg_table_name='perf_ot_daily' then
   if new.standard_1 is distinct from old.standard_1 or new.standard_2 is distinct from old.standard_2 or new.standard_25 is distinct from old.standard_25 or new.standard_3 is distinct from old.standard_3 or new.standard_35 is distinct from old.standard_35 or new.standard_hours is distinct from old.standard_hours then raise exception 'Chỉ Admin được sửa tiêu chuẩn OT.'; end if;
  end if;
 end if;
 new.updated_at=now(); return new;
end $$;
drop trigger if exists trg_guard_perf_manpower on public.perf_manpower;
create trigger trg_guard_perf_manpower before insert or update on public.perf_manpower for each row execute function public.guard_perf_resource_standards();
drop trigger if exists trg_guard_perf_ot_daily on public.perf_ot_daily;
create trigger trg_guard_perf_ot_daily before insert or update on public.perf_ot_daily for each row execute function public.guard_perf_resource_standards();
alter table public.perf_manpower enable row level security;
alter table public.perf_ot_daily enable row level security;
grant select,insert,update on public.perf_manpower,public.perf_ot_daily to authenticated;
create policy perf_manpower_read on public.perf_manpower for select to authenticated using (exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.approved=true) and exists(select 1 from public.perf_lines l where l.id=line_id and (public.is_admin() or public.can_access_line(l.line_name))));
create policy perf_manpower_insert on public.perf_manpower for insert to authenticated with check (exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.approved=true) and exists(select 1 from public.perf_lines l where l.id=line_id and (public.is_admin() or public.can_access_line(l.line_name))));
create policy perf_manpower_update on public.perf_manpower for update to authenticated using (exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.approved=true) and exists(select 1 from public.perf_lines l where l.id=line_id and (public.is_admin() or public.can_access_line(l.line_name)))) with check (exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.approved=true) and exists(select 1 from public.perf_lines l where l.id=line_id and (public.is_admin() or public.can_access_line(l.line_name))));
create policy perf_ot_daily_read on public.perf_ot_daily for select to authenticated using (exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.approved=true) and exists(select 1 from public.perf_lines l where l.id=line_id and (public.is_admin() or public.can_access_line(l.line_name))));
create policy perf_ot_daily_insert on public.perf_ot_daily for insert to authenticated with check (exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.approved=true) and exists(select 1 from public.perf_lines l where l.id=line_id and (public.is_admin() or public.can_access_line(l.line_name))));
create policy perf_ot_daily_update on public.perf_ot_daily for update to authenticated using (exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.approved=true) and exists(select 1 from public.perf_lines l where l.id=line_id and (public.is_admin() or public.can_access_line(l.line_name)))) with check (exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.approved=true) and exists(select 1 from public.perf_lines l where l.id=line_id and (public.is_admin() or public.can_access_line(l.line_name))));
revoke all on function public.guard_perf_resource_standards() from public,anon,authenticated;
