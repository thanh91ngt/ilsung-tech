-- Zalo Bot configurable scheduled reports.
-- Applied to project otptuwchthyjgvokldbm on 2026-12-21.
create table if not exists public.zalo_report_schedules (
  id uuid primary key default gen_random_uuid(),
  report_name text not null default 'Báo cáo sản xuất',
  shift text not null check (shift in ('day','night')),
  send_time time without time zone not null,
  enabled boolean not null default true,
  last_sent_on date,
  last_sent_at timestamptz,
  last_status text not null default 'pending' check (last_status in ('pending','success','failed')),
  last_error text,
  created_by uuid references auth.users(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists zalo_report_schedules_due_idx on public.zalo_report_schedules (enabled, send_time);
alter table public.zalo_report_schedules enable row level security;
drop policy if exists "Admin manage Zalo report schedules" on public.zalo_report_schedules;
create policy "Admin manage Zalo report schedules" on public.zalo_report_schedules
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
grant select, insert, update, delete on public.zalo_report_schedules to authenticated;
grant all on table public.zalo_report_schedules to service_role;
notify pgrst, 'reload schema';
do $$
declare j record;
begin
  for j in select jobid from cron.job where jobname in ('zalo-day-shift-report','zalo-night-shift-report','zalo-scheduled-report-dispatcher')
  loop perform cron.unschedule(j.jobid); end loop;
end $$;
select cron.schedule('zalo-scheduled-report-dispatcher','* * * * *',$job$
  select net.http_post(
    url := 'https://otptuwchthyjgvokldbm.supabase.co/functions/v1/zalo-webhook',
    headers := jsonb_build_object('Content-Type','application/json','X-Zalo-Report-Secret',(select decrypted_secret from vault.decrypted_secrets where name='zalo_report_cron_secret')),
    body := '{"scheduled_report":true}'::jsonb,
    timeout_milliseconds := 25000
  );
$job$);
