-- Allow signed OT adjustments on the production line input table.
-- Other production quantities (UPH, machine press, Scan) retain their existing validation rules.
alter table public.perf_lines
  drop constraint if exists perf_lines_ot_hours_check;
