import type { RecordingInteraction } from "@/types/interaction.types";
import type { CursorSample } from "@/types/cursor.types";
import type { KeystrokeEvent } from "@/types/keystroke.types";

export interface NativeRecordingManifest {
  schemaVersion: 1;
  createdAt: number;
  videoFile: string;
  width: number;
  height: number;
  frameRate: number;
  interactions: RecordingInteraction[];
  cursorSamples: CursorSample[];
  cursorEmbedded: boolean;
  keystrokes: KeystrokeEvent[];
}

const SAFE_MODIFIERS = new Set(["⌃", "⌥", "⇧", "⌘"]);
const SAFE_NAMED_KEYS = new Set([
  "Return", "Tab", "Delete", "Forward Delete", "Escape", "Home", "End", "Page Up", "Page Down",
  "←", "→", "↓", "↑", ...Array.from({ length: 12 }, (_, index) => `F${index + 1}`),
]);

function sanitizeKeystrokeKeys(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.length < 1 || value.length > 5 || !value.every((key) => typeof key === "string")) return null;
  const keys = value as string[];
  const key = keys.at(-1)!;
  const modifiers = keys.slice(0, -1);
  if (!modifiers.every((modifier) => SAFE_MODIFIERS.has(modifier)) || SAFE_MODIFIERS.has(key)) return null;
  if (SAFE_NAMED_KEYS.has(key)) return keys;
  const printableShortcut = key === "Space" || /^[A-Z0-9=\-\[\]'\\;,\/.`]$/.test(key);
  if (!printableShortcut || (!modifiers.includes("⌘") && !modifiers.includes("⌃"))) return null;
  return keys;
}

export function parseNativeRecordingManifest(value: unknown): NativeRecordingManifest {
  if (!value || typeof value !== "object") throw new Error("The Recorder sidecar is not a JSON object.");
  const manifest = value as Record<string, unknown>;
  if (manifest.schemaVersion !== 1) throw new Error("This Recorder sidecar version is not supported.");
  if (typeof manifest.videoFile !== "string" || !manifest.videoFile) {
    throw new Error("The Recorder sidecar does not identify its video file.");
  }

  const interactions = Array.isArray(manifest.interactions)
    ? manifest.interactions.flatMap((raw): RecordingInteraction[] => {
        if (!raw || typeof raw !== "object") return [];
        const event = raw as Record<string, unknown>;
        if (
          typeof event.id !== "string" ||
          event.type !== "click" ||
          typeof event.time !== "number" || !Number.isFinite(event.time) || event.time < 0 ||
          typeof event.x !== "number" || event.x < 0 || event.x > 1 ||
          typeof event.y !== "number" || event.y < 0 || event.y > 1
        ) return [];
        return [{
          id: event.id,
          type: "click",
          time: event.time,
          x: event.x,
          y: event.y,
          source: "native",
          targetHint: "other",
        }];
      })
    : [];

  const cursorSamples = (Array.isArray(manifest.cursorSamples) ? manifest.cursorSamples : [])
    .flatMap((raw): CursorSample[] => {
      if (!raw || typeof raw !== "object") return [];
      const sample = raw as Record<string, unknown>;
      const time = sample.t ?? sample.time;
      const visible = sample.v ?? sample.visible;
      const pressed = sample.p ?? sample.pressed;
      if (
        typeof time !== "number" || !Number.isFinite(time) || time < 0 ||
        typeof sample.x !== "number" || !Number.isFinite(sample.x) || sample.x < 0 || sample.x > 1 ||
        typeof sample.y !== "number" || !Number.isFinite(sample.y) || sample.y < 0 || sample.y > 1 ||
        typeof visible !== "boolean" || typeof pressed !== "boolean"
      ) return [];
      return [{ time, x: sample.x, y: sample.y, visible, pressed }];
    })
    .sort((a, b) => a.time - b.time)
    .slice(0, 250_000);

  const keystrokes = (Array.isArray(manifest.keystrokes) ? manifest.keystrokes : [])
    .flatMap((raw): KeystrokeEvent[] => {
      if (!raw || typeof raw !== "object") return [];
      const event = raw as Record<string, unknown>;
      const time = event.t ?? event.time;
      const keys = sanitizeKeystrokeKeys(event.k ?? event.keys);
      if (typeof time !== "number" || !Number.isFinite(time) || time < 0 || !keys) return [];
      return [{ time, keys }];
    })
    .sort((a, b) => a.time - b.time)
    .slice(0, 50_000);

  return {
    schemaVersion: 1,
    createdAt: typeof manifest.createdAt === "number" ? manifest.createdAt : Date.now(),
    videoFile: manifest.videoFile,
    width: typeof manifest.width === "number" ? manifest.width : 0,
    height: typeof manifest.height === "number" ? manifest.height : 0,
    frameRate: typeof manifest.frameRate === "number" ? manifest.frameRate : 60,
    interactions,
    cursorSamples,
    cursorEmbedded: typeof manifest.cursorEmbedded === "boolean" ? manifest.cursorEmbedded : true,
    keystrokes,
  };
}

export async function readNativeRecordingSidecar(file: File): Promise<NativeRecordingManifest> {
  if (file.size > 32 * 1024 * 1024) throw new Error("The Recorder sidecar is unexpectedly large.");
  return parseNativeRecordingManifest(JSON.parse(await file.text()));
}
