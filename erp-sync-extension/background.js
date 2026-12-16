const ERP_ORIGIN = "https://next.il-sungtech.com";
const SUPABASE_DEFAULT = "https://otptuwchthyjgvokldbm.supabase.co";
const ANON_KEY_DEFAULT = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im90cHR1d2NodGh5amd2b2tsZGJtIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTcwOTA4MzEsImV4cCI6MjExMjY2NjgzMX0.nSXgwory4cmv2vA7oD2nUiU7lFGfu7LG2EuuFy-PlPM";

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!sender.url) return;
  let senderUrl;
  try { senderUrl = new URL(sender.url); } catch (_) { return; }
  const allowedPath = senderUrl.pathname.startsWith("/desk/visitor-management/actual-production-input") ||
    senderUrl.pathname.startsWith("/desk/il-sung-tech-erp/actual-production-input");
  if (senderUrl.origin !== ERP_ORIGIN || !allowedPath) return;
  if (message?.type === "ERP_OUTPUT_ERROR") {
    chrome.storage.local.set({ lastError: message.message, lastAttemptAt: new Date().toISOString() });
    return;
  }
  if (message?.type !== "ERP_OUTPUT_DATA") return;
  syncPayload(message.payload).then(sendResponse).catch(error => sendResponse({ ok: false, error: String(error) }));
  return true;
});

async function syncPayload(payload) {
  const { supabaseUrl, anonKey, syncToken } = await chrome.storage.local.get(["supabaseUrl", "anonKey", "syncToken"]);
  const baseUrl = (supabaseUrl || SUPABASE_DEFAULT).replace(/\/+$/, "");
  const key = anonKey || ANON_KEY_DEFAULT;
  if (!syncToken) {
    const error = "Chưa cấu hình ERP_SYNC_TOKEN. Mở phần Cài đặt tiện ích.";
    await chrome.storage.local.set({ lastError: error, lastAttemptAt: new Date().toISOString() });
    return { ok: false, error };
  }
  const response = await fetch(baseUrl + "/functions/v1/erp-hourly-sync", {
    method: "POST",
    headers: { "Content-Type": "application/json", "apikey": key, "Authorization": "Bearer " + key,
      "x-erp-sync-token": syncToken },
    body: JSON.stringify(payload)
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = result.error || ("Supabase HTTP " + response.status);
    await chrome.storage.local.set({ lastError: error, lastAttemptAt: new Date().toISOString() });
    return { ok: false, error };
  }
  await chrome.storage.local.set({ lastSuccess: new Date().toISOString(), lastResult: result, lastError: "" });
  return { ok: true, result };
}