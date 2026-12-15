create table if not exists public.perf_stage_actuals (
  id uuid primary key default gen_random_uuid(),
  line_id uuid not null references public.perf_lines(id) on delete cascade,
  stage_name text not null check (stage_name in ('Input','Attach Metalsheet','Laser Welding','Assy Press V3','Test DMC','Test WLT','Test VSWR','Test Vision')),
  actual_qty integer not null default 0 check (actual_qty >= 0),
  updated_at timestamptz not null default now(),
  unique(line_id, stage_name)
);
alter table public.perf_stage_actuals enable row level security;
drop policy if exists perf_stage_actuals_assigned_select on public.perf_stage_actuals;
create policy perf_stage_actuals_assigned_select on public.perf_stage_actuals
for select using (
 exists (select 1 from public.perf_lines pl join public.profiles p on p.id=auth.uid()
 where pl.id=perf_stage_actuals.line_id and p.approved=true and (
 p.role='admin' or exists(select 1 from public.perf_user_line_access pla where pla.user_id=auth.uid() and pla.line_name=pl.line_name)
 or exists(select 1 from public.user_line_access ula where ula.user_id=auth.uid() and public.normalize_perf_line_name(ula.line_name)=public.normalize_perf_line_name(pl.line_name))))
);
drop policy if exists perf_stage_actuals_assigned_insert on public.perf_stage_actuals;
create policy perf_stage_actuals_assigned_insert on public.perf_stage_actuals
for insert with check (
 exists (select 1 from public.perf_lines pl join public.profiles p on p.id=auth.uid()
 where pl.id=perf_stage_actuals.line_id and p.approved=true and (
 p.role='admin' or exists(select 1 from public.perf_user_line_access pla where pla.user_id=auth.uid() and pla.line_name=pl.line_name)
 or exists(select 1 from public.user_line_access ula where ula.user_id=auth.uid() and public.normalize_perf_line_name(ula.line_name)=public.normalize_perf_line_name(pl.line_name))))
);
drop policy if exists perf_stage_actuals_assigned_update on public.perf_stage_actuals;
create policy perf_stage_actuals_assigned_update on public.perf_stage_actuals
for update using (
 exists (select 1 from public.perf_lines pl join public.profiles p on p.id=auth.uid()
 where pl.id=perf_stage_actuals.line_id and p.approved=true and (
 p.role='admin' or exists(select 1 from public.perf_user_line_access pla where pla.user_id=auth.uid() and pla.line_name=pl.line_name)
 or exists(select 1 from public.user_line_access ula where ula.user_id=auth.uid() and public.normalize_perf_line_name(ula.line_name)=public.normalize_perf_line_name(pl.line_name))))
) with check (
 exists (select 1 from public.perf_lines pl join public.profiles p on p.id=auth.uid()
 where pl.id=perf_stage_actuals.line_id and p.approved=true and (
 p.role='admin' or exists(select 1 from public.perf_user_line_access pla where pla.user_id=auth.uid() and pla.line_name=pl.line_name)
 or exists(select 1 from public.user_line_access ula where ula.user_id=auth.uid() and public.normalize_perf_line_name(ula.line_name)=public.normalize_perf_line_name(pl.line_name))))
);
