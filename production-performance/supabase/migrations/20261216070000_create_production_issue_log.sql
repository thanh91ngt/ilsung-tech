-- Production issue log with per-Line RLS.
create table if not exists public.perf_issues (
  id uuid primary key default gen_random_uuid(),
  day_id uuid not null references public.perf_days(id) on delete cascade,
  line_name text not null,
  stage_name text not null default 'Khác',
  category text not null check (category in ('Máy móc','Thiếu nhân lực','Thiếu nguyên liệu','Chất lượng','Thao tác','Khác')),
  description text not null,
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  affected_qty integer not null default 0 check (affected_qty >= 0),
  owner text,
  due_date date,
  status text not null default 'open' check (status in ('open','in_progress','resolved')),
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint perf_issues_end_after_start check (ended_at is null or ended_at >= started_at)
);
create index if not exists perf_issues_day_line_idx on public.perf_issues(day_id,line_name);
create index if not exists perf_issues_status_due_idx on public.perf_issues(status,due_date);
alter table public.perf_issues enable row level security;
drop policy if exists perf_issues_read_assigned on public.perf_issues;
create policy perf_issues_read_assigned on public.perf_issues for select to authenticated using (
 exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.approved=true)
 and exists(select 1 from public.perf_days d where d.id=perf_issues.day_id and (
  public.is_admin()
  or exists(select 1 from public.perf_user_line_access pla where pla.user_id=(select auth.uid()) and pla.line_name=perf_issues.line_name)
  or exists(select 1 from public.user_line_access ula where ula.user_id=(select auth.uid()) and public.normalize_perf_line_name(ula.line_name)=public.normalize_perf_line_name(perf_issues.line_name))
 ))
);
drop policy if exists perf_issues_insert_assigned on public.perf_issues;
create policy perf_issues_insert_assigned on public.perf_issues for insert to authenticated with check (
 created_by=(select auth.uid()) and exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.approved=true)
 and exists(select 1 from public.perf_days d where d.id=perf_issues.day_id and (
  public.is_admin()
  or exists(select 1 from public.perf_user_line_access pla where pla.user_id=(select auth.uid()) and pla.line_name=perf_issues.line_name)
  or exists(select 1 from public.user_line_access ula where ula.user_id=(select auth.uid()) and public.normalize_perf_line_name(ula.line_name)=public.normalize_perf_line_name(perf_issues.line_name))
 ))
);
drop policy if exists perf_issues_update_assigned on public.perf_issues;
create policy perf_issues_update_assigned on public.perf_issues for update to authenticated
using (
 exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.approved=true)
 and exists(select 1 from public.perf_days d where d.id=perf_issues.day_id and (
  public.is_admin()
  or exists(select 1 from public.perf_user_line_access pla where pla.user_id=(select auth.uid()) and pla.line_name=perf_issues.line_name)
  or exists(select 1 from public.user_line_access ula where ula.user_id=(select auth.uid()) and public.normalize_perf_line_name(ula.line_name)=public.normalize_perf_line_name(perf_issues.line_name))
 ))
)
with check (
 exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.approved=true)
 and exists(select 1 from public.perf_days d where d.id=perf_issues.day_id and (
  public.is_admin()
  or exists(select 1 from public.perf_user_line_access pla where pla.user_id=(select auth.uid()) and pla.line_name=perf_issues.line_name)
  or exists(select 1 from public.user_line_access ula where ula.user_id=(select auth.uid()) and public.normalize_perf_line_name(ula.line_name)=public.normalize_perf_line_name(perf_issues.line_name))
 ))
);
drop policy if exists perf_issues_admin_delete on public.perf_issues;
create policy perf_issues_admin_delete on public.perf_issues for delete to authenticated using (public.is_admin());
