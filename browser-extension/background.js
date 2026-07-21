let activeSession = null;
const MAX_CAPTURE_EVENTS = 100_000;

function isTrustedController(urlString) {
  try {
    const url = new URL(urlString || "");
    return url.hostname === "openvid.dev" || url.hostname === "localhost" || url.hostname === "127.0.0.1";
  } catch {
    return false;
  }
}

function validSessionId(value) {
  return typeof value === "string" && value.length >= 16 && value.length <= 128;
}

async function notifyCaptureTab(tabId, type, sessionId) {
  if (!tabId) return;
  await chrome.tabs.sendMessage(tabId, { type, sessionId }).catch(() => undefined);
}

async function setCaptureTab(tabId) {
  const session = activeSession;
  if (!session || !tabId || tabId === session.controllerTabId || tabId === session.captureTabId) return;
  const previousTabId = session.captureTabId;
  session.captureTabId = tabId;
  await notifyCaptureTab(previousTabId, "OPENVID_CAPTURE_DISARM", session.sessionId);
  if (activeSession === session && session.captureTabId === tabId) {
    await notifyCaptureTab(tabId, "OPENVID_CAPTURE_ARM", session.sessionId);
  }
}

async function disarmSession(session) {
  await notifyCaptureTab(session?.captureTabId, "OPENVID_CAPTURE_DISARM", session?.sessionId);
}

chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (!activeSession || tabId !== activeSession.captureTabId || changeInfo.status !== "complete") return;
  chrome.tabs.sendMessage(tabId, {
    type: "OPENVID_CAPTURE_ARM",
    sessionId: activeSession.sessionId,
  }).catch(() => undefined);
});

chrome.action.onClicked.addListener((tab) => {
  if (!activeSession || !tab.id || tab.id === activeSession.controllerTabId) return;
  setCaptureTab(tab.id).catch(() => undefined);
});

chrome.tabs.onRemoved.addListener((tabId) => {
  if (!activeSession) return;
  if (tabId === activeSession.controllerTabId) {
    const session = activeSession;
    activeSession = null;
    disarmSession(session).catch(() => undefined);
  } else if (tabId === activeSession.captureTabId) {
    activeSession.captureTabId = null;
  }
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === "OPENVID_TELEMETRY_START") {
    if (!sender.tab?.id || !isTrustedController(sender.tab.url) || !validSessionId(message.sessionId)) return;
    const previousSession = activeSession;
    activeSession = {
      sessionId: message.sessionId,
      controllerTabId: sender.tab.id,
      captureTabId: null,
      startedAt: Date.now(),
      sequence: 0,
      events: [],
    };
    if (previousSession) disarmSession(previousSession).catch(() => undefined);
    sendResponse({ ok: true });
    return;
  }

  if (message?.type === "OPENVID_CAPTURE_EVENT") {
    if (!activeSession || message.sessionId !== activeSession.sessionId) return;
    if (sender.tab?.id !== activeSession.captureTabId || activeSession.events.length >= MAX_CAPTURE_EVENTS) return;
    const payload = message.event;
    if (!payload || typeof payload.x !== "number" || typeof payload.y !== "number") return;
    const event = {
      id: `${activeSession.sessionId}_${activeSession.sequence++}`,
      type: payload.type === "focus" ? "focus" : "click",
      time: Math.max(0, (Date.now() - activeSession.startedAt) / 1000),
      x: Math.max(0, Math.min(1, payload.x)),
      y: Math.max(0, Math.min(1, payload.y)),
      targetHint: ["button", "link", "input"].includes(payload.targetHint)
        ? payload.targetHint
        : "other",
    };
    activeSession.events.push(event);
    chrome.tabs.sendMessage(activeSession.controllerTabId, {
      type: "OPENVID_TELEMETRY_EVENT",
      sessionId: activeSession.sessionId,
      event,
    }).catch(() => undefined);
    return;
  }

  if (message?.type === "OPENVID_TELEMETRY_STOP") {
    if (!activeSession || message.sessionId !== activeSession.sessionId || sender.tab?.id !== activeSession.controllerTabId) {
      sendResponse({ events: [] });
      return;
    }
    const result = activeSession;
    activeSession = null;
    disarmSession(result).catch(() => undefined);
    sendResponse({ events: result.events });
    return;
  }

  if (message?.type === "OPENVID_TELEMETRY_CANCEL") {
    if (activeSession && message.sessionId === activeSession.sessionId && sender.tab?.id === activeSession.controllerTabId) {
      const session = activeSession;
      activeSession = null;
      disarmSession(session).catch(() => undefined);
    }
    sendResponse({ ok: true });
  }
});
