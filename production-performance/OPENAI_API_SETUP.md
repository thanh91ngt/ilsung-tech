# Production Assistant – OpenAI API setup

## 1. Create an OpenAI API key
1. Sign in at https://platform.openai.com/.
2. Open https://platform.openai.com/api-keys.
3. Create a project API key for the IL Sung Tech Production Assistant.
4. Copy it once and keep it private. Do not paste it into GitHub, app.js, index.html, browser storage, Zalo, or this repository.

OpenAI API billing/credits are separate from ChatGPT subscriptions.

## 2. Add the key to Supabase Manpower
Project: `otptuwchthyjgvokldbm`

1. Open https://supabase.com/dashboard/project/otptuwchthyjgvokldbm/settings/functions
2. Open the Edge Function Secrets section (or Project Settings → Edge Functions → Secrets).
3. Add a secret:
   - Name: `OPENAI_API_KEY`
   - Value: paste the API key copied from OpenAI.
4. Save.

Optional:
- `OPENAI_MODEL` = `gpt-6.2-sol`

Do not create a `SUPABASE_*` secret; that prefix is reserved by Supabase. New Edge Function secrets are available to deployed functions immediately; no redeploy is needed.

## 3. Verify
1. Open the Production Performance Pages app and sign in.
2. Ask: `Tình hình sản xuất hiện tại thế nào?`
3. The assistant status should show `OpenAI AI`.
4. Follow up: `Line nào thấp nhất? Phân tích Line đó.`
5. Ask a two-day comparison and confirm the dashboard chart shows both days.

If the UI still says `Chưa cấu hình OPENAI_API_KEY`, check that the secret name is exactly `OPENAI_API_KEY` and that it was saved in the Manpower project above.

## Security and operational rules
- The key is read only by the Supabase Edge Function using `Deno.env.get("OPENAI_API_KEY")`.
- The key must never be sent to the browser.
- Existing login/profile approval checks remain in place.
- The assistant only reads and analyzes data; it does not write operational records.
- Production and comparison reports exclude Line Auto. Line Auto remains available only for manpower and OT reports.
- Production Scan is sourced from ERP Output.
