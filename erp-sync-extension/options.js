const DEFAULT_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im90cHR1d2NodGh5amd2b2tsZGJtIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTcwOTA4MzEsImV4cCI6MjExMjY2NjgzMX0.nSXgwory4cmv2vA7oD2nUiU7lFGfu7LG2EuuFy-PlPM";
const $ = id => document.getElementById(id);
chrome.storage.local.get(["supabaseUrl","anonKey","syncToken"], values => {
  $("supabaseUrl").value = values.supabaseUrl || "https://otptuwchthyjgvokldbm.supabase.co";
  $("anonKey").value = values.anonKey || DEFAULT_KEY;
  $("syncToken").value = values.syncToken || "";
});
$("generate").addEventListener("click", () => {
  const bytes = new Uint8Array(32); crypto.getRandomValues(bytes);
  $("syncToken").value = Array.from(bytes, b => b.toString(16).padStart(2,"0")).join("");
});
$("save").addEventListener("click", async () => {
  const values = { supabaseUrl: $("supabaseUrl").value.trim(), anonKey: $("anonKey").value.trim(), syncToken: $("syncToken").value.trim() };
  if (!/^https:\/\//.test(values.supabaseUrl) || !values.anonKey || values.syncToken.length < 32) {
    $("status").textContent = "Kiểm tra URL, anon key và token tối thiểu 32 ký tự.";
    $("status").className = "hint err"; return;
  }
  await chrome.storage.local.set(values);
  $("status").textContent = "Đã lưu cấu hình trên Chrome.";
  $("status").className = "hint ok";
});
$("copy").addEventListener("click", async () => {
  try { await navigator.clipboard.writeText($("syncToken").value); $("status").textContent = "Đã sao chép token. Hãy dán vào Supabase Secrets."; $("status").className = "hint ok"; }
  catch (_) { $("status").textContent = "Không thể tự sao chép. Hãy chọn token và nhấn Ctrl+C."; $("status").className = "hint err"; }
});
