alter table public.perf_lines alter column meal_minutes set default 70;
alter table public.perf_lines drop constraint if exists perf_lines_meal_minutes_check;
alter table public.perf_lines add constraint perf_lines_meal_minutes_check check (meal_minutes in (30,40,60,70));