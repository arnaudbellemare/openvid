import type { RecordingInteraction } from "@/types/interaction.types";

const APP_SOURCE = "openvid-app";
const EXTENSION_SOURCE = "openvid-extension";
const MAX_CAPTURE_EVENTS = 100_000;

type ExtensionMessage = {
  source?: string;
  type?: string;
  sessionId?: string;
  event?: unknown;
  events?: unknown;
};

function parseInteraction(value: unknown): RecordingInteraction | null {
  if (!value || typeof value !== "object") return null;
  const event = value as Partial<RecordingInteraction>;
  if (
    typeof event.id !== "string" ||
    (event.type !== "click" && event.type !== "focus") ||
    typeof event.time !== "number" || !Number.isFinite(event.time) ||
    typeof event.x !== "number" || event.x < 0 || event.x > 1 ||
    typeof event.y !== "number" || event.y < 0 || event.y > 1
  ) return null;
  return {
    id: event.id,
    type: event.type,
    time: Math.max(0, event.time),
    x: event.x,
    y: event.y,
    source: "browser-extension",
    targetHint: event.targetHint,
  };
}

export class InteractionTelemetryClient {
  private sessionId: string | null = null;
  private readonly events = new Map<string, RecordingInteraction>();
  private resultResolver: ((events: RecordingInteraction[]) => void) | null = null;

  constructor() {
    window.addEventListener("message", this.handleMessage);
  }

  private handleMessage = (message: MessageEvent<ExtensionMessage>) => {
    if (message.source !== window || message.origin !== window.location.origin || message.data?.source !== EXTENSION_SOURCE) return;
    if (!this.sessionId || message.data.sessionId !== this.sessionId) return;

    if (message.data.type === "OPENVID_TELEMETRY_EVENT") {
      const event = parseInteraction(message.data.event);
      if (event && this.events.size < MAX_CAPTURE_EVENTS) this.events.set(event.id, event);
    }

    if (message.data.type === "OPENVID_TELEMETRY_RESULT") {
      if (Array.isArray(message.data.events)) {
        for (const value of message.data.events) {
          const event = parseInteraction(value);
          if (event && (this.events.has(event.id) || this.events.size < MAX_CAPTURE_EVENTS)) {
            this.events.set(event.id, event);
          }
        }
      }
      this.resolveResult();
    }
  };

  private resolveResult() {
    if (!this.resultResolver) return;
    const resolver = this.resultResolver;
    this.resultResolver = null;
    resolver([...this.events.values()].sort((a, b) => a.time - b.time));
  }

  start(sessionId: string): void {
    this.sessionId = sessionId;
    this.events.clear();
    window.postMessage({
      source: APP_SOURCE,
      type: "OPENVID_TELEMETRY_START",
      sessionId,
    }, "*");
  }

  stop(): Promise<RecordingInteraction[]> {
    if (!this.sessionId) return Promise.resolve([]);
    const sessionId = this.sessionId;
    window.postMessage({
      source: APP_SOURCE,
      type: "OPENVID_TELEMETRY_STOP",
      sessionId,
    }, "*");

    return new Promise((resolve) => {
      this.resultResolver = resolve;
      setTimeout(() => {
        if (this.sessionId === sessionId) this.resolveResult();
      }, 450);
    });
  }

  cancel(): void {
    if (this.sessionId) {
      window.postMessage({
        source: APP_SOURCE,
        type: "OPENVID_TELEMETRY_CANCEL",
        sessionId: this.sessionId,
      }, "*");
    }
    this.sessionId = null;
    this.events.clear();
    this.resolveResult();
  }

  dispose(): void {
    this.cancel();
    window.removeEventListener("message", this.handleMessage);
  }
}
