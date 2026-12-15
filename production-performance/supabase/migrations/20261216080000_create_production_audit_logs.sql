-- Production Performance audit trail
create table if not exists public.perf_audit_logs (
 id uuid primary key default gen_random_uuid(),
 table_name text not null,
 operation text not null check (operation in ('INSERT','UPDATE','DELETE')),
 record_id text,
 changed_by uuid,
 actor_email text,
 old_data jsonb,
 new_data jsonb,
 changed_at timestamptz not null default now()
);
create index if not exists perf_audit_logs_changed_at_idx on public.perf_audit_logs(changed_at desc);
create index if not exists perf_audit_logs_table_changed_at_idx on public.perf_audit_logs(table_name, changed_at desc);
alter table public.perf_audit_logs enable row level security;
revoke all on public.perf_audit_logs from anon, authenticated;
grant select on public.perf_audit_logs to authenticated;
drop policy if exists perf_audit_logs_admin_select on public.perf_audit_logs;
create policy perf_audit_logs_admin_select on public.perf_audit_logs for select to authenticated using (public.is_admin());
create or replace function public.capture_perf_audit_log()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare old_row jsonb; new_row jsonb; row_data jsonb; pk text;
begin
 if TG_OP = 'INSERT' then new_row := to_jsonb(NEW); row_data := new_row;
 elsif TG_OP = 'UPDATE' then old_row := to_jsonb(OLD); new_row := to_jsonb(NEW); row_data := new_row;
 else old_row := to_jsonb(OLD); row_data := old_row; end if;
 pk := coalesce(row_data->>'id', row_data->>'line_id', row_data->>'day_id', '');
 insert into public.perf_audit_logs(table_name,operation,record_id,changed_by,actor_email,old_data,new_data)
 values (TG_TABLE_NAME,TG_OP,pk,auth.uid(),auth.jwt()->>'email',old_row,new_row);
 if TG_OP = 'DELETE' then return OLD; end if; return NEW;
end;
$$;
revoke all on function public.capture_perf_audit_log() from public, anon, authenticated;
drop trigger if exists perf_audit_perf_lines on public.perf_lines;
create trigger perf_audit_perf_lines after insert or update or delete on public.perf_lines for each row execute function public.capture_perf_audit_log();
drop trigger if exists perf_audit_perf_checkpoints on public.perf_checkpoints;
create trigger perf_audit_perf_checkpoints after insert or update or delete on public.perf_checkpoints for each row execute function public.capture_perf_audit_log();
drop trigger if exists perf_audit_perf_stage_actuals on public.perf_stage_actuals;
create trigger perf_audit_perf_stage_actuals after insert or update or delete on public.perf_stage_actuals for each row execute function public.capture_perf_audit_log();
drop trigger if exists perf_audit_perf_issues on public.perf_issues;
create trigger perf_audit_perf_issues after insert or update or delete on public.perf_issues for each row execute function public.capture_perf_audit_log();
