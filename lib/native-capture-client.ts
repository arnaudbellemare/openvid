import type {
  NativeCaptureAvailability,
  NativeCaptureOptions,
  NativeCaptureSources,
  NativeCaptureStatus,
} from "@/types/native-capture.types";

const ENDPOINT = "/api/native-capture";

async function readJson<T>(response: Response): Promise<T> {
  const body = await response.json().catch(() => ({})) as { error?: string } & T;
  if (!response.ok) throw new Error(body.error || `Native capture request failed (${response.status}).`);
  return body;
}

export async function getNativeCaptureAvailability(): Promise<NativeCaptureAvailability> {
  return readJson(await fetch(`${ENDPOINT}?action=availability`, { cache: "no-store" }));
}

export async function listNativeCaptureSources(): Promise<NativeCaptureSources> {
  return readJson(await fetch(`${ENDPOINT}?action=sources`, { cache: "no-store" }));
}

export async function getNativeCaptureStatus(sessionId?: string | null): Promise<NativeCaptureStatus> {
  const query = new URLSearchParams({ action: "status" });
  if (sessionId) query.set("sessionId", sessionId);
  return readJson(await fetch(`${ENDPOINT}?${query}`, { cache: "no-store" }));
}

async function command(action: string, body: Record<string, unknown> = {}): Promise<NativeCaptureStatus> {
  return readJson(await fetch(ENDPOINT, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ action, ...body }),
  }));
}

export function startNativeCapture(options: NativeCaptureOptions): Promise<NativeCaptureStatus> {
  return command("start", { options });
}

export function pauseNativeCapture(sessionId: string): Promise<NativeCaptureStatus> {
  return command("pause", { sessionId });
}

export function resumeNativeCapture(sessionId: string): Promise<NativeCaptureStatus> {
  return command("resume", { sessionId });
}

export function stopNativeCapture(sessionId: string): Promise<NativeCaptureStatus> {
  return command("stop", { sessionId });
}

export function cancelNativeCapture(sessionId: string): Promise<NativeCaptureStatus> {
  return command("cancel", { sessionId });
}

export async function cleanupNativeCapture(sessionId: string): Promise<void> {
  await command("cleanup", { sessionId });
}

export async function fetchNativeCaptureFile(
  sessionId: string,
  kind: "video" | "manifest"
): Promise<File> {
  const query = new URLSearchParams({ action: "result", sessionId, kind });
  const response = await fetch(`${ENDPOINT}?${query}`, { cache: "no-store" });
  if (!response.ok) {
    const body = await response.json().catch(() => ({})) as { error?: string };
    throw new Error(body.error || `Could not download the native ${kind}.`);
  }
  const blob = await response.blob();
  const fallback = kind === "video" ? `openvid-${sessionId}.mp4` : `openvid-${sessionId}.openvid.json`;
  const disposition = response.headers.get("content-disposition") || "";
  const encodedName = disposition.match(/filename\*=UTF-8''([^;]+)/i)?.[1];
  const quotedName = disposition.match(/filename="([^"]+)"/i)?.[1];
  const fileName = encodedName ? decodeURIComponent(encodedName) : quotedName || fallback;
  return new File([blob], fileName, { type: blob.type || (kind === "video" ? "video/mp4" : "application/json") });
}

export async function getNativeCaptureFileInfo(
  sessionId: string,
  kind: "video" | "manifest"
): Promise<{ size: number }> {
  const query = new URLSearchParams({ action: "result", sessionId, kind });
  const response = await fetch(`${ENDPOINT}?${query}`, { method: "HEAD", cache: "no-store" });
  if (!response.ok) throw new Error(`Could not inspect the native ${kind}.`);
  const size = Number(response.headers.get("content-length"));
  if (!Number.isSafeInteger(size) || size < 1) throw new Error(`The native ${kind} has an invalid size.`);
  return { size };
}
