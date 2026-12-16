create table if not exists public.perf_erp_hourly_output (
  id uuid primary key default gen_random_uuid(),
  production_date date not null,
  shift text not null check (shift in ('day','night')),
  team text not null,
  line_name text not null,
  model text,
  hour_index smallint not null check (hour_index between 0 and 11),
  hour_start time not null,
  hour_end time not null,
  input_qty integer not null default 0 check (input_qty >= 0),
  output_qty integer not null default 0 check (output_qty >= 0),
  erp_record_name text,
  source_key text,
  synced_at timestamptz not null default now(),
  unique (production_date, shift, team, line_name, hour_index)
);
create index if not exists perf_erp_hourly_output_lookup_idx
  on public.perf_erp_hourly_output (production_date, shift, line_name, hour_index);
alter table public.perf_erp_hourly_output enable row level security;
revoke all on public.perf_erp_hourly_output from anon, authenticated;
grant all on public.perf_erp_hourly_output to service_role;
create table if not exists public.perf_erp_sync_runs (
  id uuid primary key default gen_random_uuid(),
  production_date date,
  shift text,
  team text,
  status text not null check (status in ('success','error')),
  rows_received integer not null default 0,
  slots_received integer not null default 0,
  error_message text,
  synced_at timestamptz not null default now()
);
create index if not exists perf_erp_sync_runs_recent_idx on public.perf_erp_sync_runs (synced_at desc);
alter table public.perf_erp_sync_runs enable row level security;
revoke all on public.perf_erp_sync_runs from anon, authenticated;
grant all on public.perf_erp_sync_runs to service_role;
