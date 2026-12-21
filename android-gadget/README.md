# ILSUNG Production Gadget
Android native home-screen widget: Day/Night shift, previous/next production date, refresh, actual/target/balance and per-Line status. Supabase password login; JWT stored using Android EncryptedSharedPreferences; REST requests use the authenticated JWT and therefore rely on existing RLS.

## Build
GitHub Actions workflow `.github/workflows/build-android-gadget.yml` produces a debug APK artifact. Configure repository Actions secret `SUPABASE_ANON_KEY` with the project's public anon/publishable key.

## Data mapping to validate
Current first-pass mapping reads perf_days -> perf_lines -> latest perf_checkpoints row per line. Actual is max(scan, machine_press); target is checkpoint.target. Confirm the intended metric/checkpoint mapping before operational release.