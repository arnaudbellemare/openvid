const APP_SOURCE = "openvid-app";
const EXTENSION_SOURCE = "openvid-extension";

window.addEventListener("message", (event) => {
  if (event.source !== window || event.origin !== window.location.origin || event.data?.source !== APP_SOURCE) return;
  const { type, sessionId } = event.data;
  if (![
    "OPENVID_TELEMETRY_START",
    "OPENVID_TELEMETRY_STOP",
    "OPENVID_TELEMETRY_CANCEL",
  ].includes(type)) return;

  chrome.runtime.sendMessage({ type, sessionId }).then((response) => {
    if (type !== "OPENVID_TELEMETRY_STOP") return;
    window.postMessage({
      source: EXTENSION_SOURCE,
      type: "OPENVID_TELEMETRY_RESULT",
      sessionId,
      events: response?.events || [],
    }, "*");
  }).catch(() => undefined);
});

chrome.runtime.onMessage.addListener((message) => {
  if (message?.type !== "OPENVID_TELEMETRY_EVENT") return;
  window.postMessage({
    source: EXTENSION_SOURCE,
    type: "OPENVID_TELEMETRY_EVENT",
    sessionId: message.sessionId,
    event: message.event,
  }, "*");
});

window.postMessage({ source: EXTENSION_SOURCE, type: "OPENVID_EXTENSION_READY" }, "*");
