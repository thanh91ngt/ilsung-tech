# ILSUNG-Tech Production Performance MVP

Open the deployed GitHub Pages site: https://thanh91ngt.github.io/ilsung-tech/ (after enabling GitHub Pages with the GitHub Actions source). The deployment workflow publishes the `production-performance` folder whenever that folder changes on `main`.

## Backend
- Existing Supabase project: **Manpower** (`otptuwchthyjgvokldbm`).
- Uses Supabase Auth email/password.
- SQL schema and RLS are in `supabase/migrations`.
- Only users with `profiles.approved = true` can access the performance tables.

## Features
- Day shift 08:00–17:00; night shift 20:00–05:00 next day.
- Three checkpoints: 11:00/23:00, 14:00/02:00, 16:00/04:00.
- Per-Line Model, UPH, meal 30/60 minutes, OT hours, press and scan actuals.
- Add/remove Lines; copy previous day's Line, Model, UPH and meal duration only.
- Daily persistence and two-day Scan dashboard comparison.

## Calculations
- Target checkpoint 1: elapsed 3 hours × UPH.
- Target checkpoint 2: (elapsed 6 hours − meal duration) × UPH.
- Target checkpoint 3: (elapsed 8 hours − meal duration − 10-minute break) × UPH.
- Forecast: latest non-zero Scan + observed Scan/hour × (remaining productive shift hours + OT hours). It is an estimate.
- The 10-minute break is assumed at 15:00–15:10 for day shift and 03:00–03:10 for night shift. Confirm if the night break differs.

## GitHub deployment
1. Open repository Settings → Pages.
2. Under Build and deployment → Source, select **GitHub Actions**.
3. The workflow `.github/workflows/deploy-production-performance.yml` checks `app.js` syntax and deploys this folder on pushes to `main`.
4. Check the Actions tab. A successful deployment publishes the app at https://thanh91ngt.github.io/ilsung-tech/.

GitHub Pages serves static frontend files only. Authentication and database access are provided by the existing Supabase project. The Supabase anon/publishable key in `app.js` is a public client key; access must remain protected by Supabase RLS. Never place a service-role key in frontend code.
