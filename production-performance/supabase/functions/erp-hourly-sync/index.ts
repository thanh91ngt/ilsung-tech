import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-erp-sync-token",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const NIGHT_HOURS = [
  ["20:00:00","21:00:00"],["21:00:00","22:00:00"],["22:00:00","23:00:00"],
  ["23:00:00","00:00:00"],["00:00:00","01:00:00"],["01:00:00","02:00:00"],
  ["02:00:00","03:00:00"],["03:00:00","04:00:00"],["04:00:00","05:00:00"],
  ["05:00:00","06:00:00"],["06:00:00","07:00:00"],["07:00:00","08:00:00"],
];
const DAY_HOURS = [
  ["08:00:00","09:00:00"],["09:00:00","10:00:00"],["10:00:00","11:00:00"],
  ["11:00:00","12:00:00"],["12:00:00","13:00:00"],["13:00:00","14:00:00"],
  ["14:00:00","15:00:00"],["15:00:00","16:00:00"],["16:00:00","17:00:00"],
  ["17:00:00","18:00:00"],["18:00:00","19:00:00"],["19:00:00","20:00:00"],
];
function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}
function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let out = 0;
  for (let i = 0; i < a.length; i++) out |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return out === 0;
}
Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const expected = Deno.env.get("ERP_SYNC_TOKEN") ?? "";
  const supplied = req.headers.get("x-erp-sync-token") ?? "";
  if (!expected || !supplied || !safeEqual(expected, supplied)) return json({ error: "Unauthorized: configure matching ERP_SYNC_TOKEN" }, 401);
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceKey) return json({ error: "Supabase server configuration missing" }, 500);
  let body: any;
  try { body = await req.json(); } catch { return json({ error: "Invalid JSON" }, 400); }
  const msg = body?.message ?? body;
  const productionDate = String(msg?.plan_date ?? "");
  const shiftRaw = String(msg?.shift ?? "");
  const shift = shiftRaw.toLowerCase() === "night" ? "night" : shiftRaw.toLowerCase() === "day" ? "day" : "";
  const team = String(msg?.team ?? "").trim();
  const rows = msg?.rows;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(productionDate) || !shift || !team || !Array.isArray(rows)) {
    return json({ error: "ERP payload missing plan_date, shift, team or rows" }, 400);
  }
  const hours = shift === "night" ? NIGHT_HOURS : DAY_HOURS;
  const records: any[] = [];
  for (const row of rows) {
    const line = String(row?.line ?? row?.line_raw ?? "").trim();
    if (!line || !Array.isArray(row?.slots)) continue;
    for (let i = 0; i < Math.min(12, row.slots.length); i++) {
      const slot = row.slots[i];
      if (slot == null) continue;
      const input = Number(slot.input ?? 0), output = Number(slot.output ?? 0);
      if (!Number.isInteger(input) || input < 0 || !Number.isInteger(output) || output < 0) return json({ error: `Invalid quantity for ${line}, slot ${i}` }, 400);
      records.push({
        production_date: productionDate, shift, team, line_name: line,
        model: String(row.model_raw ?? row.model ?? ""), hour_index: i,
        hour_start: hours[i][0], hour_end: hours[i][1], input_qty: input, output_qty: output,
        source_key: String(row.key ?? line) + ":" + i,
        erp_record_name: Array.isArray(row.names) ? (row.names[i] ?? null) : null,
        synced_at: new Date().toISOString(),
      });
    }
  }
  const headers = { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`,
    "Content-Type": "application/json", Prefer: "resolution=merge-duplicates,return=minimal" };
  try {
    for (let i = 0; i < records.length; i += 500) {
      const url = new URL("/rest/v1/perf_erp_hourly_output", supabaseUrl);
      url.searchParams.set("on_conflict", "production_date,shift,team,line_name,hour_index");
      const response = await fetch(url, { method: "POST", headers, body: JSON.stringify(records.slice(i, i + 500)) });
      if (!response.ok) throw new Error(`Database upsert failed (${response.status}): ${(await response.text()).slice(0, 500)}`);
    }
    const logResponse = await fetch(new URL("/rest/v1/perf_erp_sync_runs", supabaseUrl), {
      method: "POST", headers, body: JSON.stringify({ production_date: productionDate, shift, team,
        status: "success", rows_received: rows.length, slots_received: records.length }),
    });
    if (!logResponse.ok) throw new Error("Could not write sync log");
    return json({ success: true, production_date: productionDate, shift, team, lines_received: rows.length, slots_upserted: records.length });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown sync error";
    await fetch(new URL("/rest/v1/perf_erp_sync_runs", supabaseUrl), {
      method: "POST", headers, body: JSON.stringify({ production_date: productionDate, shift, team,
        status: "error", rows_received: rows.length, slots_received: records.length, error_message: message.slice(0, 500) }),
    }).catch(() => {});
    return json({ error: message }, 502);
  }
});
