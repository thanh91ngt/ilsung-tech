# Production Assistant – Groq Free setup

## 1. Create a Groq API key
1. Sign in at https://console.groq.com/.
2. Open https://console.groq.com/keys.
3. Create an API key for the IL Sung Tech Production Assistant.
4. Copy it once and keep it private. Never paste it into GitHub, app.js, browser storage, Zalo, or this repository.

Groq provides a Free plan with model-specific rate limits. The published base limits for `openai/gpt-oss-120b` are 10 requests/minute, 100 requests/day, 8,000 tokens/minute and 200,000 tokens/day. Actual account limits can vary; check https://console.groq.com/settings/limits. A report that calls the AI twice consumes two requests.

## 2. Add the key to Supabase Manpower
Project: `otptuwchthyjgvokldbm`

1. Open https://supabase.com/dashboard/project/otptuwchthyjgvokldbm/settings/functions
2. In Edge Function Secrets, add:
   - Name: `GROQ_API_KEY`
   - Value: paste the Groq API key.
3. Save.

Optional:
- `GROQ_MODEL` = `openai/gpt-oss-120b`

Supabase makes new Edge Function secrets available immediately; no redeploy is needed.

## 3. Verify
1. Open the Production Performance Pages app and hard refresh.
2. Ask: `Tình hình sản xuất hiện tại thế nào?`
3. Confirm the assistant status displays `Groq Free`.
4. Follow up: `Line nào thấp nhất? Phân tích Line đó.`
5. Ask a two-day comparison and confirm the dashboard chart shows both days.

## Security and operational rules
- `GROQ_API_KEY` is read only by the Supabase Edge Function using `Deno.env.get("GROQ_API_KEY")`.
- The key must never be sent to the browser.
- Existing login/profile approval checks remain in place.
- The assistant only reads and analyzes data; it does not write operational records.
- Production and comparison reports exclude Line Auto. Line Auto remains available only for manpower and OT reports.
- Production Scan is sourced from ERP Output.
- The old `OPENAI_API_KEY` secret is no longer used by this function. This deployment does not delete it.
