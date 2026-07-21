let activeSessionId = null;

function targetHint(target) {
  if (!(target instanceof Element)) return "other";
  if (target.closest("button,[role='button']")) return "button";
  if (target.closest("a[href],[role='link']")) return "link";
  if (target.closest("input,textarea,select,[contenteditable='true']")) return "input";
  return "other";
}

function sendInteraction(type, event) {
  if (!activeSessionId || !event.isTrusted) return;
  const width = Math.max(1, window.innerWidth);
  const height = Math.max(1, window.innerHeight);
  chrome.runtime.sendMessage({
    type: "OPENVID_CAPTURE_EVENT",
    sessionId: activeSessionId,
    event: {
      type,
      x: event.clientX / width,
      y: event.clientY / height,
      targetHint: targetHint(event.target),
    },
  }).catch(() => undefined);
}

document.addEventListener("pointerdown", (event) => sendInteraction("click", event), true);
document.addEventListener("focusin", (event) => {
  const element = event.target;
  if (!(element instanceof Element)) return;
  const rect = element.getBoundingClientRect();
  sendInteraction("focus", {
    isTrusted: event.isTrusted,
    clientX: rect.left + rect.width / 2,
    clientY: rect.top + rect.height / 2,
    target: element,
  });
}, true);

chrome.runtime.onMessage.addListener((message) => {
  if (message?.type === "OPENVID_CAPTURE_ARM") activeSessionId = message.sessionId;
  if (message?.type === "OPENVID_CAPTURE_DISARM" && message.sessionId === activeSessionId) {
    activeSessionId = null;
  }
});
