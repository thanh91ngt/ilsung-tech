(() => {
  const CHANNEL = "ILSUNG_ERP_OUTPUT_SYNC";
  window.addEventListener("message", event => {
    if (event.source !== window || event.origin !== location.origin) return;
    const data = event.data;
    if (!data || data.channel !== CHANNEL) return;
    if (data.type === "ERP_OUTPUT_DATA" && data.payload) {
      chrome.runtime.sendMessage({ type: "ERP_OUTPUT_DATA", payload: data.payload }).catch(() => {});
    } else if (data.type === "ERP_OUTPUT_ERROR") {
      chrome.runtime.sendMessage({ type: "ERP_OUTPUT_ERROR", message: data.message }).catch(() => {});
    }
  });
})();