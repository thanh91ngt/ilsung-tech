chrome.storage.local.get(["lastSuccess","lastError","lastResult","syncToken"], v => {
  const state = document.getElementById("state"), last = document.getElementById("last");
  if (!v.syncToken) { state.textContent = "Chưa cấu hình token."; state.className = "err"; }
  else if (v.lastError) { state.textContent = "Lỗi: " + v.lastError; state.className = "err"; }
  else if (v.lastSuccess) { state.textContent = "Đồng bộ gần nhất thành công"; state.className = "ok"; }
  else { state.textContent = "Đã cấu hình, đang chờ dữ liệu ERP."; }
  if (v.lastSuccess) last.textContent = new Date(v.lastSuccess).toLocaleString("vi-VN") + (v.lastResult ? " · " + v.lastResult.slots_upserted + " khung giờ" : "");
});
document.getElementById("settings").addEventListener("click", () => chrome.runtime.openOptionsPage());