#!/usr/bin/env node
// OpenVid CLI — drive the native macOS ScreenCaptureKit companion (openvid-mac-capture)
// from the shell, so an agent (or a script) can record a window/display to an
// MP4 + .openvid.json sidecar without the browser getDisplayMedia permission prompt.
//
// Commands:
//   openvid list [--json]                 List capturable displays and windows.
//   openvid record <selector> [options]   Start recording (blocks until stop/duration).
//   openvid stop | pause | resume         Control the active recording.
//   openvid status [--json]               Show the current session.
//   openvid doctor                        Check platform, binary, and permission.
//
// Selectors:
//   --window <query>     Match a window by "Application Title" (case-insensitive substring).
//   --window-id <n>      Exact ScreenCaptureKit window id (from `list`).
//   --display [n]        Capture display n (1-based, default 1).
//   --display-id <n>     Exact display id (from `list`).
//
// Options:
//   --out <path>         Output .mp4 path. Default ~/Movies/OpenVid/OpenVid-<ts>.mp4
//   --fps <n>            Frame rate 24-120 (default 60).
//   --duration <sec>     Auto-stop after N seconds (otherwise run until `stop`).
//   --mic                Also capture the microphone (default off).
//   --no-system-audio    Do not capture system audio (default on).
//   --embed-cursor       Draw the cursor into the video instead of the sidecar track.
//   --clicks             Render click ripples into the video (default off).
//   --no-keystrokes      Do not record Cmd/Ctrl shortcut telemetry (default on).
//   --json               Machine-readable output where supported.
//
// The `record` command is meant to be launched in the background; a later `stop`
// (or the --duration timer) finalizes the file and prints the result paths.

import { spawn, execFile } from "node:child_process";
import { accessSync, constants as fsConstants, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import net from "node:net";
import { homedir } from "node:os";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(HERE, "..");
const STATE_DIR = join(homedir(), ".openvid-cli");
const SESSION_FILE = join(STATE_DIR, "session.json");
const SOCK_PATH = join(STATE_DIR, "control.sock");
const MAX_RESULT_BYTES = 4 * 1024 * 1024 * 1024 - 128 * 1024 * 1024;

// ---------- small helpers ----------

function die(message, code = 1) {
  process.stderr.write(`openvid: ${message}\n`);
  process.exit(code);
}

function log(message) {
  process.stderr.write(`${message}\n`);
}

function ensureStateDir() {
  mkdirSync(STATE_DIR, { recursive: true, mode: 0o700 });
}

function readSession() {
  try {
    return JSON.parse(readFileSync(SESSION_FILE, "utf8"));
  } catch {
    return null;
  }
}

function writeSession(session) {
  ensureStateDir();
  writeFileSync(SESSION_FILE, JSON.stringify(session, null, 2));
}

function pidAlive(pid) {
  if (!pid) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === "EPERM";
  }
}

// Resolve the native companion binary. Priority:
//   1. $OPENVID_NATIVE_CAPTURE_BINARY (absolute path)
//   2. the repo's release build
//   3. the repo's debug build
//   4. /usr/local/bin/openvid-mac-capture
function binaryPath() {
  const configured = process.env.OPENVID_NATIVE_CAPTURE_BINARY;
  if (configured && isAbsolute(configured) && existsSync(configured)) return configured;
  const candidates = [
    join(REPO_ROOT, "native/macos/.build/release/openvid-mac-capture"),
    join(REPO_ROOT, "native/macos/.build/debug/openvid-mac-capture"),
    "/usr/local/bin/openvid-mac-capture",
  ];
  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate;
  }
  return null;
}

function requireBinary() {
  const path = binaryPath();
  if (!path) {
    die(
      "the native capture companion was not found.\n" +
      "  Build it:  swift build -c release --package-path native/macos\n" +
      "  Or set OPENVID_NATIVE_CAPTURE_BINARY to its absolute path.",
    );
  }
  try {
    accessSync(path, fsConstants.X_OK);
  } catch {
    die(`the capture companion at ${path} is not executable.`);
  }
  return path;
}

// Parse `--flag value` / `--flag` / `--flag=value` style args into a map.
function parseArgs(argv) {
  const flags = {};
  const positional = [];
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token.startsWith("--")) {
      const eq = token.indexOf("=");
      if (eq !== -1) {
        flags[token.slice(2, eq)] = token.slice(eq + 1);
      } else {
        const key = token.slice(2);
        const next = argv[i + 1];
        if (next !== undefined && !next.startsWith("--")) {
          flags[key] = next;
          i += 1;
        } else {
          flags[key] = true;
        }
      }
    } else {
      positional.push(token);
    }
  }
  return { flags, positional };
}

// Run `openvid-mac-capture list` and return { displays, windows }.
async function nativeList() {
  const bin = requireBinary();
  const { stdout } = await execFileAsync(bin, ["list"], {
    timeout: 20_000,
    maxBuffer: 8 * 1024 * 1024,
    encoding: "utf8",
  });
  const event = stdout
    .trim()
    .split(/\r?\n/)
    .reverse()
    .map((line) => {
      try { return JSON.parse(line); } catch { return null; }
    })
    .find((value) => value && value.event === "sources");
  if (!event) throw new Error("the capture companion did not return a source list (check Screen Recording permission).");
  const displays = (Array.isArray(event.displays) ? event.displays : [])
    .filter((d) => Number.isInteger(d.id))
    .map((d, index) => ({ ...d, index: index + 1 }));
  const windows = (Array.isArray(event.windows) ? event.windows : [])
    .filter((w) => Number.isInteger(w.id) && w.width > 100 && w.height > 100);
  return { displays, windows };
}

// ---------- source resolution ----------

async function resolveSource(flags) {
  const { displays, windows } = await nativeList();

  if (flags["window-id"] !== undefined) {
    const id = Number(flags["window-id"]);
    const match = windows.find((w) => w.id === id);
    if (!match) throw new Error(`no window with id ${id}. Run \`openvid list\`.`);
    return windowSource(match);
  }

  if (flags["display-id"] !== undefined) {
    const id = Number(flags["display-id"]);
    const match = displays.find((d) => d.id === id);
    if (!match) throw new Error(`no display with id ${id}. Run \`openvid list\`.`);
    return displaySource(match);
  }

  if (flags.display !== undefined) {
    const n = flags.display === true ? 1 : Number(flags.display);
    if (!Number.isInteger(n) || n < 1) throw new Error("--display expects a 1-based display number.");
    const match = displays[n - 1];
    if (!match) throw new Error(`display ${n} not found (${displays.length} available).`);
    return displaySource(match);
  }

  if (flags.window !== undefined) {
    if (flags.window === true) throw new Error("--window needs a search string, e.g. --window \"Voice Commander\".");
    const query = String(flags.window).toLowerCase();
    const matches = windows.filter((w) =>
      `${w.application || ""} ${w.title || ""}`.toLowerCase().includes(query));
    if (matches.length === 0) throw new Error(`no window matched "${flags.window}". Run \`openvid list\`.`);
    if (matches.length > 1) {
      const listing = matches
        .map((w) => `    id ${w.id}  ${w.application} — ${w.title || "(untitled)"} [${w.width}x${w.height}]`)
        .join("\n");
      throw new Error(
        `"${flags.window}" matched ${matches.length} windows; narrow it or use --window-id:\n${listing}`,
      );
    }
    return windowSource(matches[0]);
  }

  throw new Error("choose a source: --window <query>, --window-id <n>, --display [n], or --display-id <n>.");
}

function windowSource(w) {
  return { type: "window", id: w.id, title: w.title || "Untitled", application: w.application || "Unknown", width: w.width, height: w.height };
}

function displaySource(d) {
  return { type: "display", id: d.id, name: `Display ${d.index}`, width: d.width, height: d.height };
}

function describeSource(source) {
  if (source.type === "window") return `${source.application} — ${source.title} (window ${source.id}, ${source.width}x${source.height})`;
  return `${source.name} (display ${source.id}, ${source.width}x${source.height})`;
}

// ---------- capture request ----------

function defaultOutPath() {
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  return join(homedir(), "Movies", "OpenVid", `OpenVid-${stamp}.mp4`);
}

function buildCaptureRequest(source, flags) {
  const outRaw = flags.out ? String(flags.out) : defaultOutPath();
  const outputPath = isAbsolute(outRaw) ? outRaw : resolve(process.cwd(), outRaw);
  if (!/\.mp4$/i.test(outputPath)) throw new Error("--out must end in .mp4");
  const manifestPath = outputPath.replace(/\.mp4$/i, ".openvid.json");
  mkdirSync(dirname(outputPath), { recursive: true });

  const fps = flags.fps !== undefined ? Number(flags.fps) : 60;
  if (!Number.isInteger(fps) || fps < 24 || fps > 120) throw new Error("--fps must be an integer between 24 and 120.");

  const cursorTrack = !flags["embed-cursor"];
  const request = {
    sourceType: source.type,
    ...(source.type === "display"
      ? {
          displayId: source.id,
          width: Math.max(320, Math.min(4096, Math.round(source.width || 1920))),
          height: Math.max(240, Math.min(4096, Math.round(source.height || 1080))),
        }
      : { windowId: source.id }),
    outputPath,
    manifestPath,
    fps,
    systemAudio: !flags["no-system-audio"],
    microphone: Boolean(flags.mic),
    showsCursor: !cursorTrack,
    showsClicks: Boolean(flags.clicks),
    cursorTrack,
    keystrokes: !flags["no-keystrokes"],
    maxFileSizeBytes: MAX_RESULT_BYTES,
  };
  return { request, outputPath, manifestPath };
}

// ---------- control channel (unix socket) ----------

// Forward a single command to the running supervisor. Resolves with the ack line.
function sendControl(command) {
  return new Promise((resolvePromise, reject) => {
    const socket = net.connect(SOCK_PATH);
    let reply = "";
    const timer = setTimeout(() => {
      socket.destroy();
      reject(new Error("timed out talking to the recorder."));
    }, 5_000);
    socket.on("connect", () => socket.write(`${command}\n`));
    socket.setEncoding("utf8");
    socket.on("data", (chunk) => {
      reply += chunk;
      if (reply.includes("\n")) {
        clearTimeout(timer);
        socket.end();
        resolvePromise(reply.trim());
      }
    });
    socket.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
  });
}

// ---------- commands ----------

async function cmdList(flags) {
  const { displays, windows } = await nativeList();
  if (flags.json) {
    process.stdout.write(`${JSON.stringify({ displays, windows }, null, 2)}\n`);
    return;
  }
  log("Displays:");
  for (const d of displays) log(`  ${d.index}. id ${d.id}  ${d.width}x${d.height}`);
  log("");
  log("Windows:");
  for (const w of windows) {
    log(`  id ${String(w.id).padStart(4)}  ${w.application} — ${w.title || "(untitled)"}  [${w.width}x${w.height}]`);
  }
}

async function cmdStatus(flags) {
  const session = readSession();
  if (!session) {
    if (flags.json) process.stdout.write(`${JSON.stringify({ phase: "idle" })}\n`);
    else log("No recording session.");
    return;
  }
  const alive = pidAlive(session.pid);
  const phase = alive ? session.phase : (session.phase === "recording" || session.phase === "starting" ? "unknown" : session.phase);
  const view = { ...session, phase, supervisorAlive: alive };
  if (flags.json) {
    process.stdout.write(`${JSON.stringify(view, null, 2)}\n`);
    return;
  }
  log(`Phase:    ${phase}`);
  log(`Source:   ${session.sourceLabel}`);
  log(`Output:   ${session.outputPath}`);
  log(`Sidecar:  ${session.manifestPath}`);
  if (session.startedAt) log(`Started:  ${new Date(session.startedAt).toLocaleString()}`);
  log(`Recorder: ${alive ? `running (pid ${session.pid})` : "not running"}`);
}

async function cmdControl(command) {
  const session = readSession();
  if (!session) die("no recording session found.");
  if (!pidAlive(session.pid)) die(`the recorder (pid ${session.pid}) is no longer running; last phase was "${session.phase}".`);
  try {
    const ack = await sendControl(command);
    log(`${command}: ${ack}`);
    if (command === "stop") log(`Finalizing — the file will be at:\n  ${session.outputPath}\n  ${session.manifestPath}`);
  } catch (error) {
    // Fallback: if the socket is gone but the process lives, SIGTERM triggers a graceful stop.
    if (command === "stop") {
      try { process.kill(session.pid, "SIGTERM"); log("stop: sent via signal fallback."); return; } catch { /* ignore */ }
    }
    die(`could not ${command}: ${error.message}`);
  }
}

async function cmdDoctor() {
  log(`Platform:   ${process.platform === "darwin" ? "macOS ✓" : `${process.platform} ✗ (native capture is macOS-only)`}`);
  const bin = binaryPath();
  log(`Companion:  ${bin ? `${bin} ✓` : "not found ✗ — swift build -c release --package-path native/macos"}`);
  if (bin && process.platform === "darwin") {
    try {
      const { displays, windows } = await nativeList();
      log(`Permission: Screen Recording granted ✓ (${displays.length} display(s), ${windows.length} window(s))`);
    } catch (error) {
      log(`Permission: ✗ ${error.message}`);
      log("            Grant it in System Settings → Privacy & Security → Screen Recording.");
    }
  }
}

// The long-lived recorder. Spawns the companion, exposes a control socket, and
// finalizes on stop / duration / signal. Run this in the background.
async function cmdRecord(flags) {
  if (process.platform !== "darwin") die("native capture is only available on macOS.");
  const bin = requireBinary();

  const existing = readSession();
  if (existing && pidAlive(existing.pid)) {
    die(`a recording is already active (pid ${existing.pid}, phase ${existing.phase}). Run \`openvid stop\` first.`);
  }

  const source = await resolveSource(flags);
  const { request, outputPath, manifestPath } = buildCaptureRequest(source, flags);
  const sourceLabel = describeSource(source);

  ensureStateDir();
  rmSync(SOCK_PATH, { force: true });

  const child = spawn(bin, ["record", JSON.stringify(request)], { stdio: ["pipe", "pipe", "pipe"] });

  const session = {
    pid: process.pid,
    capturePid: child.pid,
    phase: "starting",
    sourceLabel,
    outputPath,
    manifestPath,
    startedAt: null,
    sock: SOCK_PATH,
  };
  writeSession(session);
  log(`Recording ${sourceLabel}`);
  log(`  → ${outputPath}`);

  const update = (patch) => {
    Object.assign(session, patch);
    writeSession(session);
  };

  let finished = false;
  const finish = (code, extra = {}) => {
    if (finished) return;
    finished = true;
    server.close();
    rmSync(SOCK_PATH, { force: true });
    const ok = code === 0 || session.phase === "completed";
    update({ phase: ok ? "completed" : "error", ...extra });
    const event = { event: ok ? "done" : "failed", videoPath: outputPath, manifestPath, ...extra };

    // When stdout is a pipe — which it is for any caller capturing this output —
    // writes are asynchronous, and exiting straight away truncates the final
    // event. Wait for the flush, with an unref'd timer so a stdout that never
    // drains cannot hang the process instead.
    let exited = false;
    const exit = () => {
      if (exited) return;
      exited = true;
      process.exit(ok ? 0 : 1);
    };
    process.stdout.write(`${JSON.stringify(event)}\n`, exit);
    setTimeout(exit, 2_000).unref?.();
  };

  const forward = (command) => {
    if (child.stdin.destroyed) return false;
    child.stdin.write(`${command}\n`);
    return true;
  };

  // Control socket: newline-delimited pause | resume | stop.
  const server = net.createServer((socket) => {
    socket.setEncoding("utf8");
    let buffer = "";
    socket.on("data", (chunk) => {
      buffer += chunk;
      const nl = buffer.indexOf("\n");
      if (nl === -1) return;
      const command = buffer.slice(0, nl).trim().toLowerCase();
      if (["pause", "resume", "stop"].includes(command)) {
        const ok = forward(command);
        if (command === "stop") update({ phase: "stopping" });
        socket.end(`${ok ? "ok" : "recorder-closed"}\n`);
      } else {
        socket.end("error: expected pause|resume|stop\n");
      }
    });
    socket.on("error", () => { /* client hung up */ });
  });
  server.on("error", (error) => log(`control socket error: ${error.message}`));
  server.listen(SOCK_PATH);

  // Parse the companion's newline-delimited JSON events.
  let stdoutBuffer = "";
  child.stdout.setEncoding("utf8");
  child.stdout.on("data", (chunk) => {
    stdoutBuffer += chunk;
    const lines = stdoutBuffer.split(/\r?\n/);
    stdoutBuffer = lines.pop() || "";
    for (const line of lines) {
      if (!line) continue;
      let event;
      try { event = JSON.parse(line); } catch { continue; }
      switch (event.event) {
        case "ready":
          log(`Ready — ${event.width}x${event.height}, cursor ${event.cursorTracking ? "tracked" : "embedded"}, keys ${event.keystrokeTracking ? "on" : "off"}`);
          break;
        case "recording-started":
          update({ phase: "recording", startedAt: event.timestampMs || Date.now() });
          log("● Recording started.");
          break;
        case "recording-paused": update({ phase: "paused" }); log("⏸ Paused."); break;
        case "recording-resumed": update({ phase: "recording" }); log("▶ Resumed."); break;
        case "recording-stopped":
        case "recording-recovered":
          update({ phase: "completed" });
          log(`■ Stopped — ${event.interactions ?? 0} clicks, ${event.cursorSamples ?? 0} cursor samples, ${event.keystrokes ?? 0} keystrokes.`);
          break;
        case "warning": log(`⚠ ${event.message || event.code}`); break;
        case "error": update({ phase: "error", error: event.message }); log(`✗ ${event.message}`); break;
        default: break;
      }
    }
  });

  let stderrBuffer = "";
  child.stderr.setEncoding("utf8");
  child.stderr.on("data", (chunk) => { stderrBuffer = `${stderrBuffer}${chunk}`.slice(-8192); });

  child.on("error", (error) => finish(1, { error: error.message }));
  child.on("close", (code) => finish(code ?? 1, session.error ? { error: session.error } : (code === 0 ? {} : { error: stderrBuffer.trim() || `capture exited (${code}).` })));

  // Optional auto-stop.
  if (flags.duration !== undefined) {
    const seconds = Number(flags.duration);
    if (!Number.isFinite(seconds) || seconds <= 0) die("--duration must be a positive number of seconds.");
    log(`Auto-stop in ${seconds}s.`);
    setTimeout(() => { log("Duration reached — stopping."); forward("stop"); update({ phase: "stopping" }); }, seconds * 1000);
  }

  // Graceful stop on signals so a killed background job still finalizes the MP4.
  const onSignal = () => { log("Signal received — stopping."); forward("stop"); update({ phase: "stopping" }); };
  process.on("SIGTERM", onSignal);
  process.on("SIGINT", onSignal);
}

// ---------- entry ----------

async function main() {
  const [, , command, ...rest] = process.argv;
  const { flags } = parseArgs(rest);
  try {
    switch (command) {
      case "list": await cmdList(flags); break;
      case "record": await cmdRecord(flags); break;
      case "stop": await cmdControl("stop"); break;
      case "pause": await cmdControl("pause"); break;
      case "resume": await cmdControl("resume"); break;
      case "status": await cmdStatus(flags); break;
      case "doctor": await cmdDoctor(flags); break;
      case undefined:
      case "help":
      case "--help":
      case "-h":
        process.stdout.write(HELP);
        break;
      default:
        die(`unknown command "${command}". Run \`openvid help\`.`);
    }
  } catch (error) {
    die(error.message);
  }
}

const HELP = `openvid — record a macOS window or display to MP4 + .openvid.json (no browser needed)

Usage:
  openvid list [--json]
  openvid record --window "Voice Commander" [--out demo.mp4] [--duration 30] [--mic] [--fps 60]
  openvid record --display 1 [options]
  openvid stop | pause | resume
  openvid status [--json]
  openvid doctor

Run \`record\` in the background, drive your demo, then \`openvid stop\`.
The resulting .mp4 + .openvid.json import together into the OpenVid editor.
`;

main();
