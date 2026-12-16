(() => {
  if (window.__ilsungErpOutputSyncInstalled) return;
  window.__ilsungErpOutputSyncInstalled = true;
  const API_PATH = "/api/method/ilsungtech_erp.api.actual_production_input.get_saved_actual_data_grouped";
  const CHANNEL = "ILSUNG_ERP_OUTPUT_SYNC";
  let latestApiUrl = null;
  let lastPayloadSignature = "";
  let busy = false;

  function publish(data, url) {
    const message = data?.message ?? data;
    if (!message || !Array.isArray(message.rows) || !message.plan_date || !message.shift) return;
    const signature = JSON.stringify([message.plan_date, message.shift, message.team,
      message.rows.map(r => [r.line, r.slots?.map(s => s?.output ?? null)])]);
    if (signature === lastPayloadSignature) return;
    lastPayloadSignature = signature;
    window.postMessage({ channel: CHANNEL, type: "ERP_OUTPUT_DATA", payload: data,
      sourceUrl: String(url || "") }, location.origin);
  }

  const nativeFetch = window.fetch.bind(window);
  window.fetch = async (...args) => {
    const response = await nativeFetch(...args);
    try {
      const requestUrl = typeof args[0] === "string" ? args[0] : args[0]?.url;
      const url = new URL(requestUrl, location.href);
      if (url.origin === location.origin && url.pathname === API_PATH) {
        latestApiUrl = url.href;
        response.clone().json().then(data => publish(data, url.href)).catch(() => {});
      }
    } catch (_) {}
    return response;
  };

  const nativeOpen = XMLHttpRequest.prototype.open;
  const nativeSend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function(method, url, ...rest) {
    try {
      const parsed = new URL(url, location.href);
      this.__ilsungErpSyncUrl = parsed.origin === location.origin && parsed.pathname === API_PATH ? parsed.href : null;
      if (this.__ilsungErpSyncUrl) latestApiUrl = this.__ilsungErpSyncUrl;
    } catch (_) { this.__ilsungErpSyncUrl = null; }
    return nativeOpen.call(this, method, url, ...rest);
  };
  XMLHttpRequest.prototype.send = function(...args) {
    if (this.__ilsungErpSyncUrl) {
      this.addEventListener("load", () => {
        try { publish(JSON.parse(this.responseText), this.__ilsungErpSyncUrl); } catch (_) {}
      });
    }
    return nativeSend.apply(this, args);
  };

  async function refreshFromLastRequest() {
    if (busy || !latestApiUrl || document.visibilityState === "hidden") return;
    busy = true;
    try {
      const url = new URL(latestApiUrl);
      if (url.origin !== location.origin || url.pathname !== API_PATH) return;
      if (url.searchParams.has("_")) url.searchParams.set("_", String(Date.now()));
      const response = await nativeFetch(url.href, { method: "GET", credentials: "same-origin",
        headers: { "Accept": "application/json" }, cache: "no-store" });
      if (!response.ok) throw new Error("ERP HTTP " + response.status);
      publish(await response.json(), url.href);
    } catch (error) {
      window.postMessage({ channel: CHANNEL, type: "ERP_OUTPUT_ERROR",
        message: String(error?.message || error) }, location.origin);
    } finally { busy = false; }
  }

  setInterval(refreshFromLastRequest, 60000);
})();