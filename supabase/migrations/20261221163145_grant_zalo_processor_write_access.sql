-- Allow the trusted Zalo data processor (service_role) to create and update Stop line records.
-- RLS remains enabled; service_role is never exposed to the browser.
GRANT USAGE ON SCHEMA public TO service_role;
GRANT INSERT, SELECT, UPDATE ON TABLE public.perf_issues TO service_role;
