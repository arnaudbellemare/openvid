import { spawn, execFile, type ChildProcessWithoutNullStreams } from "node:child_process";
import { access, mkdir, mkdtemp, readdir, rm, stat } from "node:fs/promises";
import { constants as fsConstants, createReadStream } from "node:fs";
import { tmpdir } from "node:os";
import { basename, isAbsolute, join } from "node:path";
import { Readable } from "node:stream";
import { promisify } from "node:util";
import type {
  NativeCaptureOptions,
  NativeCapturePhase,
  NativeCaptureSource,
  NativeCaptureStatus,
} from "@/types/native-capture.types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const execFileAsync = promisify(execFile);
const SESSION_ROOT = join(tmpdir(), "openvid-native-capture");
const MAX_EVENT_LINE = 1024 * 1024;
const MAX_COMMAND_BODY_BYTES = 64 * 1024;
const MAX_NATIVE_RESULT_BYTES = 4 * 1024 * 1024 * 1024;
const NATIVE_RESULT_SAFETY_BYTES = 128 * 1024 * 1024;

interface ServerSession {
  sessionId: string;
  phase: NativeCapturePhase;
  startedAt: number | null;
  updatedAt: number;
  directory: string;
  videoPath: string;
  manifestPath: string;
  fileName: string;
  process: ChildProcessWithoutNullStreams | null;
  error?: string;
  cursorTracking?: boolean;
  keystrokeTracking?: boolean;
  cursorEmbedded?: boolean;
  discardResult: boolean;
  stopTimer?: ReturnType<typeof setTimeout>;
}

declare global {
  var __openvidNativeCaptureSession: ServerSession | undefined;
}

function currentSession(): ServerSession | null {
  return globalThis.__openvidNativeCaptureSession ?? null;
}

function setCurrentSession(session: ServerSession | undefined): void {
  globalThis.__openvidNativeCaptureSession = session;
}

function isLoopbackHostname(value: string): boolean {
  const hostname = value.replace(/^\[|\]$/g, "").toLowerCase();
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1";
}

function isAuthorized(request: Request): boolean {
  const target = new URL(request.url);
  if (!isLoopbackHostname(target.hostname) && process.env.OPENVID_NATIVE_CAPTURE !== "1") return false;
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try {
    const source = new URL(origin);
    if (source.host === target.host) return true;
    return isLoopbackHostname(source.hostname) &&
      isLoopbackHostname(target.hostname) &&
      source.port === target.port;
  } catch {
    return false;
  }
}

// Resolution order matches the openvid CLI, so `swift build --package-path
// native/macos` makes the companion usable from both the shell and the app
// without also having to install it or point an env var at it.
function binaryCandidates(): string[] {
  const configured = process.env.OPENVID_NATIVE_CAPTURE_BINARY;
  return [
    ...(configured && isAbsolute(configured) ? [configured] : []),
    join(process.cwd(), "native/macos/.build/release/openvid-mac-capture"),
    join(process.cwd(), "native/macos/.build/debug/openvid-mac-capture"),
    "/usr/local/bin/openvid-mac-capture",
  ];
}

async function resolveBinaryPath(): Promise<string | null> {
  for (const candidate of binaryCandidates()) {
    try {
      await access(/* turbopackIgnore: true */ candidate, fsConstants.X_OK);
      return candidate;
    } catch { /* try the next candidate */ }
  }
  return null;
}

async function requireBinaryPath(): Promise<string> {
  const resolved = await resolveBinaryPath();
  if (!resolved) throw new Error("The macOS capture companion is not installed.");
  return resolved;
}

async function availabilityReason(request: Request): Promise<string | null> {
  if (process.platform !== "darwin") return "Native capture is available only on macOS.";
  if (!isAuthorized(request)) return "Native capture is disabled for non-local Recorder sessions.";
  if (await resolveBinaryPath()) return null;
  return "The macOS capture companion is not installed. Build it with `swift build -c release --package-path native/macos`, or set OPENVID_NATIVE_CAPTURE_BINARY to its absolute path.";
}

function publicStatus(session: ServerSession | null = currentSession()): NativeCaptureStatus {
  if (!session) return { sessionId: null, phase: "idle", startedAt: null, updatedAt: Date.now() };
  return {
    sessionId: session.sessionId,
    phase: session.phase,
    startedAt: session.startedAt,
    updatedAt: session.updatedAt,
    fileName: session.fileName,
    error: session.error,
    cursorTracking: session.cursorTracking,
    keystrokeTracking: session.keystrokeTracking,
    cursorEmbedded: session.cursorEmbedded,
  };
}

function json(data: unknown, init?: ResponseInit): Response {
  return Response.json(data, { ...init, headers: { "cache-control": "no-store", ...init?.headers } });
}

function errorResponse(message: string, status = 400): Response {
  return json({ error: message }, { status });
}

function parseSource(value: unknown): NativeCaptureSource | null {
  if (!value || typeof value !== "object") return null;
  const source = value as Record<string, unknown>;
  if ((source.type !== "display" && source.type !== "window") ||
      !Number.isInteger(source.id) || (source.id as number) < 0 || (source.id as number) > 0xffff_ffff) return null;
  const width = typeof source.width === "number" && Number.isFinite(source.width) ? Math.round(source.width) : 1920;
  const height = typeof source.height === "number" && Number.isFinite(source.height) ? Math.round(source.height) : 1080;
  if (source.type === "display") {
    return { type: "display", id: source.id as number, name: typeof source.name === "string" ? source.name.slice(0, 200) : "Display", width, height };
  }
  return {
    type: "window",
    id: source.id as number,
    title: typeof source.title === "string" ? source.title.slice(0, 500) : "Untitled",
    application: typeof source.application === "string" ? source.application.slice(0, 200) : "Unknown",
    width,
    height,
  };
}

function parseOptions(value: unknown): NativeCaptureOptions | null {
  if (!value || typeof value !== "object") return null;
  const options = value as Record<string, unknown>;
  const source = parseSource(options.source);
  if (!source) return null;
  const fps = Number(options.fps);
  if (!Number.isInteger(fps) || fps < 24 || fps > 120) return null;
  const bool = (key: string, fallback: boolean) => typeof options[key] === "boolean" ? options[key] as boolean : fallback;
  return {
    source,
    fps,
    systemAudio: bool("systemAudio", true),
    microphone: bool("microphone", false),
    cursorTrack: bool("cursorTrack", true),
    showsClicks: bool("showsClicks", false),
    keystrokes: bool("keystrokes", true),
  };
}

function updateFromEvent(session: ServerSession, event: Record<string, unknown>): void {
  session.updatedAt = Date.now();
  switch (event.event) {
    case "ready":
      session.cursorTracking = event.cursorTracking === true;
      session.keystrokeTracking = event.keystrokeTracking === true;
      session.cursorEmbedded = event.cursorEmbedded === true;
      break;
    case "recording-started":
      session.phase = "recording";
      session.startedAt = typeof event.timestampMs === "number" ? event.timestampMs : Date.now();
      break;
    case "recording-paused": session.phase = "paused"; break;
    case "recording-resumed": session.phase = "recording"; break;
    case "recording-stopped":
    case "recording-recovered": session.phase = "completed"; break;
    case "error":
      session.error = typeof event.message === "string" ? event.message : "Native capture failed.";
      break;
  }
}

function attachOutput(session: ServerSession, child: ChildProcessWithoutNullStreams): void {
  let stdoutBuffer = "";
  let stderrBuffer = "";
  child.stdout.setEncoding("utf8");
  child.stderr.setEncoding("utf8");
  child.stdout.on("data", (chunk: string) => {
    stdoutBuffer += chunk;
    if (stdoutBuffer.length > MAX_EVENT_LINE * 2) stdoutBuffer = stdoutBuffer.slice(-MAX_EVENT_LINE);
    const lines = stdoutBuffer.split(/\r?\n/);
    stdoutBuffer = lines.pop() || "";
    for (const line of lines) {
      if (!line || line.length > MAX_EVENT_LINE) continue;
      try { updateFromEvent(session, JSON.parse(line) as Record<string, unknown>); } catch { /* ignore non-protocol output */ }
    }
  });
  child.stderr.on("data", (chunk: string) => {
    stderrBuffer = `${stderrBuffer}${chunk}`.slice(-8_192);
  });
  child.on("error", (cause) => {
    session.phase = "error";
    session.error = cause.message;
    session.updatedAt = Date.now();
  });
  child.on("close", async (code) => {
    if (session.stopTimer) clearTimeout(session.stopTimer);
    session.process = null;
    session.updatedAt = Date.now();
    if (session.discardResult) {
      await rm(/* turbopackIgnore: true */ session.directory, { recursive: true, force: true }).catch(() => undefined);
      if (currentSession()?.sessionId === session.sessionId) setCurrentSession(undefined);
      return;
    }
    const hasResults = await Promise.all([
      stat(/* turbopackIgnore: true */ session.videoPath).then((value) => value.size > 0).catch(() => false),
      stat(/* turbopackIgnore: true */ session.manifestPath).then((value) => value.size > 0).catch(() => false),
    ]).then(([video, manifest]) => video && manifest);
    if (hasResults && (code === 0 || session.phase === "completed")) {
      session.phase = "completed";
      return;
    }
    session.phase = "error";
    session.error ||= stderrBuffer.trim() || `Native capture exited unexpectedly (${code ?? "signal"}).`;
  });
}

async function startSession(options: NativeCaptureOptions): Promise<ServerSession> {
  const existing = currentSession();
  if (existing && ["starting", "recording", "paused", "stopping"].includes(existing.phase)) {
    throw new Error("A native recording is already active.");
  }
  if (existing?.phase === "completed") {
    throw new Error("A completed native recording is still waiting to be imported.");
  }
  if (existing?.process) throw new Error("The previous native capture process is still closing.");
  if (existing) await rm(/* turbopackIgnore: true */ existing.directory, { recursive: true, force: true }).catch(() => undefined);

  // Resolve before creating the session directory so a missing companion cannot
  // leave an orphaned temp directory behind.
  const binary = await requireBinaryPath();
  await mkdir(SESSION_ROOT, { recursive: true, mode: 0o700 });
  const directory = await mkdtemp(join(SESSION_ROOT, "session-"));
  const sessionId = basename(directory).replace(/^session-/, "");
  const fileName = `Recorder-${new Date().toISOString().replace(/[:.]/g, "-")}.mp4`;
  const videoPath = join(directory, fileName);
  const manifestPath = join(directory, fileName.replace(/\.mp4$/i, ".openvid.json"));
  const source = options.source;
  const requestedDimensions = source.type === "display"
    ? {
        width: Math.max(320, Math.min(4096, Math.round(source.width || 1920))),
        height: Math.max(240, Math.min(4096, Math.round(source.height || 1080))),
      }
    : {};
  const captureRequest = {
    sourceType: source.type,
    ...(source.type === "display" ? { displayId: source.id } : { windowId: source.id }),
    outputPath: videoPath,
    manifestPath,
    ...requestedDimensions,
    fps: options.fps,
    systemAudio: options.systemAudio,
    microphone: options.microphone,
    showsCursor: !options.cursorTrack,
    showsClicks: options.showsClicks,
    cursorTrack: options.cursorTrack,
    keystrokes: options.keystrokes,
    maxFileSizeBytes: MAX_NATIVE_RESULT_BYTES - NATIVE_RESULT_SAFETY_BYTES,
  };
  const child = spawn(/* turbopackIgnore: true */ binary, ["record", JSON.stringify(captureRequest)], {
    stdio: ["pipe", "pipe", "pipe"],
    env: { ...process.env },
  });
  const session: ServerSession = {
    sessionId,
    phase: "starting",
    startedAt: null,
    updatedAt: Date.now(),
    directory,
    videoPath,
    manifestPath,
    fileName,
    process: child,
    discardResult: false,
  };
  setCurrentSession(session);
  attachOutput(session, child);
  return session;
}

async function waitForCaptureStart(session: ServerSession, timeoutMs = 15_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (session.phase === "starting" && session.process && Date.now() < deadline) {
    await new Promise((resolveWait) => setTimeout(resolveWait, 25));
  }
}

async function restoreCompletedSession(sessionId: string): Promise<ServerSession | null> {
  if (!/^[A-Za-z0-9_-]{4,64}$/.test(sessionId)) return null;
  const directory = join(SESSION_ROOT, `session-${sessionId}`);
  const entries = await readdir(/* turbopackIgnore: true */ directory, { withFileTypes: true }).catch(() => []);
  const video = entries.find((entry) => entry.isFile() && entry.name.endsWith(".mp4"));
  const manifest = entries.find((entry) => entry.isFile() && entry.name.endsWith(".openvid.json"));
  if (!video || !manifest) return null;
  const videoPath = join(directory, video.name);
  const manifestPath = join(directory, manifest.name);
  const [videoInfo, manifestInfo] = await Promise.all([
    stat(/* turbopackIgnore: true */ videoPath),
    stat(/* turbopackIgnore: true */ manifestPath),
  ]);
  if (videoInfo.size < 1 || manifestInfo.size < 1) return null;
  const restored: ServerSession = {
    sessionId,
    phase: "completed",
    startedAt: null,
    updatedAt: Math.max(videoInfo.mtimeMs, manifestInfo.mtimeMs),
    directory,
    videoPath,
    manifestPath,
    fileName: video.name,
    process: null,
    discardResult: false,
  };
  return restored;
}

async function requireSession(sessionId: unknown): Promise<ServerSession> {
  if (typeof sessionId !== "string") throw new Error("The native recording session was not found.");
  const session = currentSession();
  if (session?.sessionId === sessionId) return session;
  if (session) throw new Error("A different native recording session is currently active.");
  const restored = await restoreCompletedSession(sessionId);
  if (!restored) throw new Error("The native recording session was not found.");
  const concurrentSession = currentSession();
  if (concurrentSession) {
    if (concurrentSession.sessionId === sessionId) return concurrentSession;
    throw new Error("A different native recording session became active while recovery was running.");
  }
  setCurrentSession(restored);
  return restored;
}

// A session has at most one pending kill timer. Replacing it without clearing the
// previous one would leave an earlier stop's SIGTERM armed against a process that
// a later command is still shepherding.
function armStopTimer(session: ServerSession, onTimeout: () => void, delayMs: number): ReturnType<typeof setTimeout> {
  if (session.stopTimer) clearTimeout(session.stopTimer);
  return setTimeout(onTimeout, delayMs);
}

function sendCommand(session: ServerSession, command: "pause" | "resume" | "stop"): void {
  if (!session.process || session.process.stdin.destroyed) throw new Error("The native recorder is not accepting commands.");
  session.process.stdin.write(`${command}\n`);
  session.updatedAt = Date.now();
}

async function listSources(): Promise<unknown> {
  const { stdout } = await execFileAsync(/* turbopackIgnore: true */ await requireBinaryPath(), ["list"], {
    timeout: 20_000, maxBuffer: 4 * 1024 * 1024, encoding: "utf8",
  });
  const event = stdout.trim().split(/\r?\n/).reverse().map((line) => {
    try { return JSON.parse(line) as Record<string, unknown>; } catch { return null; }
  }).find((value) => value?.event === "sources");
  if (!event) throw new Error("The native companion did not return a source list.");
  const displays = (Array.isArray(event.displays) ? event.displays : []).flatMap((value, index) => {
    const source = value as Record<string, unknown>;
    if (!Number.isInteger(source.id) || typeof source.width !== "number" || typeof source.height !== "number") return [];
    return [{ type: "display", id: source.id, name: `Display ${index + 1}`, width: source.width, height: source.height }];
  });
  const windows = (Array.isArray(event.windows) ? event.windows : []).flatMap((value) => {
    const source = value as Record<string, unknown>;
    if (!Number.isInteger(source.id) || typeof source.width !== "number" || typeof source.height !== "number") return [];
    return [{
      type: "window",
      id: source.id,
      title: typeof source.title === "string" ? source.title : "Untitled",
      application: typeof source.application === "string" ? source.application : "Unknown",
      width: source.width,
      height: source.height,
    }];
  });
  return { displays, windows };
}

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const action = url.searchParams.get("action") || "availability";
  const reason = await availabilityReason(request);
  if (action === "availability") return json({ available: !reason, reason: reason || undefined, activeSession: publicStatus() });
  if (reason) return errorResponse(reason, 503);
  if (action === "status") {
    const requested = url.searchParams.get("sessionId");
    if (requested) {
      try { return json(publicStatus(await requireSession(requested))); }
      catch { return errorResponse("The native recording session was not found.", 404); }
    }
    return json(publicStatus());
  }
  if (action === "sources") {
    try { return json(await listSources()); } catch (cause) {
      return errorResponse(cause instanceof Error ? cause.message : "Could not list native capture sources.", 500);
    }
  }
  if (action === "result") {
    try {
      const session = await requireSession(url.searchParams.get("sessionId"));
      if (session.phase !== "completed") return errorResponse("The native recording is not ready yet.", 409);
      const kind = url.searchParams.get("kind");
      if (kind !== "video" && kind !== "manifest") return errorResponse("Result kind must be video or manifest.");
      const path = kind === "video" ? session.videoPath : session.manifestPath;
      const info = await stat(/* turbopackIgnore: true */ path);
      const name = basename(path);
      const stream = Readable.toWeb(createReadStream(/* turbopackIgnore: true */ path)) as ReadableStream;
      return new Response(stream, { headers: {
        "content-type": kind === "video" ? "video/mp4" : "application/json; charset=utf-8",
        "content-length": String(info.size),
        "content-disposition": `attachment; filename="${name.replace(/["\\]/g, "_")}"; filename*=UTF-8''${encodeURIComponent(name)}`,
        "cache-control": "no-store",
        "x-content-type-options": "nosniff",
      }});
    } catch (cause) {
      return errorResponse(cause instanceof Error ? cause.message : "Could not read the native recording.", 404);
    }
  }
  return errorResponse("Unknown native capture action.", 404);
}

export async function POST(request: Request): Promise<Response> {
  const reason = await availabilityReason(request);
  if (reason) return errorResponse(reason, 503);
  const declaredLength = Number(request.headers.get("content-length") || "0");
  if (Number.isFinite(declaredLength) && declaredLength > MAX_COMMAND_BODY_BYTES) {
    return errorResponse("Native capture command is too large.", 413);
  }
  let body: Record<string, unknown>;
  try {
    const rawBody = await request.text();
    if (new TextEncoder().encode(rawBody).byteLength > MAX_COMMAND_BODY_BYTES) {
      return errorResponse("Native capture command is too large.", 413);
    }
    const parsed = JSON.parse(rawBody) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return errorResponse("Expected a JSON object request body.");
    }
    body = parsed as Record<string, unknown>;
  } catch { return errorResponse("Expected a JSON request body."); }
  try {
    switch (body.action) {
      case "start": {
        const options = parseOptions(body.options);
        if (!options) return errorResponse("Native capture options are invalid.");
        const session = await startSession(options);
        await waitForCaptureStart(session);
        return json(publicStatus(session), { status: 201 });
      }
      case "pause": {
        const session = await requireSession(body.sessionId);
        if (session.phase !== "recording") return errorResponse("Only an active recording can be paused.", 409);
        sendCommand(session, "pause");
        return json(publicStatus(session), { status: 202 });
      }
      case "resume": {
        const session = await requireSession(body.sessionId);
        if (session.phase !== "paused") return errorResponse("Only a paused recording can be resumed.", 409);
        sendCommand(session, "resume");
        return json(publicStatus(session), { status: 202 });
      }
      case "stop": {
        const session = await requireSession(body.sessionId);
        if (!["starting", "recording", "paused"].includes(session.phase)) return errorResponse("The recording is not active.", 409);
        sendCommand(session, "stop");
        session.phase = "stopping";
        session.stopTimer = armStopTimer(session, () => session.process?.kill("SIGTERM"), 30_000);
        return json(publicStatus(session), { status: 202 });
      }
      case "cancel": {
        const session = await requireSession(body.sessionId);
        session.discardResult = true;
        if (session.process) {
          if (!session.process.stdin.destroyed) session.process.stdin.write("stop\n");
          session.stopTimer = armStopTimer(session, () => {
            const child = session.process;
            child?.kill("SIGTERM");
            setTimeout(() => {
              if (session.process === child) child?.kill("SIGKILL");
            }, 2_000);
          }, 8_000);
        } else {
          await rm(/* turbopackIgnore: true */ session.directory, { recursive: true, force: true });
          setCurrentSession(undefined);
        }
        return json(publicStatus(session), { status: 202 });
      }
      case "cleanup": {
        const session = await requireSession(body.sessionId);
        if (session.process) return errorResponse("The native recorder is still active.", 409);
        await rm(/* turbopackIgnore: true */ session.directory, { recursive: true, force: true });
        setCurrentSession(undefined);
        return json(publicStatus(null));
      }
      default: return errorResponse("Unknown native capture command.", 404);
    }
  } catch (cause) {
    return errorResponse(cause instanceof Error ? cause.message : "Native capture command failed.", 409);
  }
}
