---
name: recorder-capture
description: Recording screen video in Recorder (OpenVid) — the `openvid` CLI, the native macOS ScreenCaptureKit companion, the .openvid.json sidecar format, and the browser vs native capture paths. Use when recording a window or display, automating a capture from a script or agent, or debugging why a recording failed.
metadata:
  tags: recorder, openvid, capture, screen-recording, macos, cli
---

# Recorder capture

Recorder has **two** capture paths. Pick the right one — they fail for different reasons.

| Path | Entry point | Needs | Use when |
|------|-------------|-------|----------|
| **Browser** | `useScreenRecording` → `navigator.mediaDevices.getDisplayMedia()` | User clicks through the OS share picker | A human is driving the UI |
| **Native** | `openvid-mac-capture` (Swift/ScreenCaptureKit) | macOS 15+, Screen Recording permission | Scripts, agents, headless automation, higher quality |

**An agent cannot use the browser path.** `getDisplayMedia` requires a human to approve the
native share picker; in an automated/sandboxed browser it throws `NotAllowedError: Permission denied`.
Always use the native path for automation.

## CLI (preferred for automation)

`scripts/openvid-cli.mjs`, registered as the `openvid` bin. Dependency-free Node.

```bash
node scripts/openvid-cli.mjs doctor    # platform + companion + permission check — run this first
node scripts/openvid-cli.mjs list      # capturable displays and windows (--json for parsing)
```

Recording is a supervisor process: start it in the background, drive the demo, then stop it.

```bash
node scripts/openvid-cli.mjs record --window "Voice Commander" --out ~/Movies/demo.mp4 &
node scripts/openvid-cli.mjs status                 # phase: starting|recording|paused|stopping|completed
node scripts/openvid-cli.mjs pause                  # optional
node scripts/openvid-cli.mjs resume
node scripts/openvid-cli.mjs stop                   # finalizes the MP4 + sidecar
```

Self-terminating variant (no separate stop):

```bash
node scripts/openvid-cli.mjs record --display 1 --duration 30 --out ~/Movies/demo.mp4
```

**Poll `status` until `phase == "recording"` before performing the actions you want captured.**
Starting the capture takes a beat; anything you do before that is not in the video.

### Selectors

- `--window <query>` — substring match on `"<Application> <Title>"`, case-insensitive. Errors and
  lists candidates if ambiguous.
- `--window-id <n>` / `--display-id <n>` — exact ids from `list`.
- `--display [n]` — 1-based display number (default 1).

### Options

| Flag | Default | Notes |
|------|---------|-------|
| `--out <path.mp4>` | `~/Movies/OpenVid/OpenVid-<ts>.mp4` | Must end in `.mp4`; sidecar path is derived. |
| `--fps <24-120>` | 60 | |
| `--duration <sec>` | — | Auto-stop. |
| `--mic` | off | Adds a microphone track. |
| `--no-system-audio` | on | |
| `--embed-cursor` | off | Draw the cursor **into** the video instead of the sidecar track. |
| `--clicks` | off | Render click ripples into the video. |
| `--no-keystrokes` | on | |

State lives in `~/.openvid-cli/` (session JSON + a unix control socket). Only one recording at a
time. `SIGTERM`/`SIGINT` forwards a graceful `stop`, so a killed background job still finalizes a
valid MP4 rather than a truncated file.

## Native companion directly

The CLI wraps `native/macos` (`openvid-mac-capture`). Build it once:

```bash
swift build -c release --package-path native/macos
```

Binary resolution order: `$OPENVID_NATIVE_CAPTURE_BINARY` (absolute) → `native/macos/.build/release/`
→ `.build/debug/` → `/usr/local/bin/openvid-mac-capture`.

Raw protocol — `record` takes one JSON argument and reads newline commands (`pause`/`resume`/`stop`)
on **stdin**, emitting newline-delimited JSON events on stdout:

```
ready → recording-started → [recording-paused/recording-resumed]* → recording-stopped
warning | error | recording-recovered
```

`recording-recovered` means ScreenCaptureKit died but a valid partial MP4 was salvaged — treat the
file as usable but incomplete.

The web app drives this same binary through `app/api/native-capture/route.ts`
(loopback-only) and `lib/native-capture-client.ts`.

## Output: MP4 + `.openvid.json` sidecar

Every capture produces **a pair**. They belong together — the editor imports them as a unit
(`readNativeRecordingSidecar` / `parseNativeRecordingManifest` in `lib/native-recording-manifest.ts`).

```json
{
  "schemaVersion": 1,
  "createdAt": 1784481473246,
  "videoFile": "demo.mp4",
  "width": 2400, "height": 1728, "frameRate": 60,
  "interactions": [{ "id": "native_0", "type": "click", "time": 1.5, "x": 0.5, "y": 0.5,
                     "source": "native", "targetHint": "other" }],
  "cursorSamples": [{ "t": 0.1, "x": 0.5, "y": 0.5, "v": true, "p": false }],
  "cursorEmbedded": false,
  "keystrokes": [{ "t": 2.0, "k": ["cmd", "S"] }]
}
```

- Coordinates are **normalized 0–1** against the capture frame.
- Times are on a **pause-adjusted** timeline shared by video, cursor, and keystrokes.
- `interactions` feed automatic zoom (`generateAutomaticZoomFragments`); an empty array means the
  editor falls back to default zoom fragments.
- `cursorEmbedded: true` means the pointer is baked into the pixels and `cursorSamples` is absent.

## Permissions and their failure modes

- **Screen Recording** (required) — without it `list` returns nothing useful and `record` throws
  `permissionDenied`. Grant in System Settings → Privacy & Security → Screen Recording.
- **Input Monitoring** (optional) — needed for the cursor track and keystrokes. Without it the
  companion **silently falls back** to an embedded cursor and no keystroke track. If you expected
  `cursorSamples` and got `cursorEmbedded: true`, this is why.
- **Microphone** (only with `--mic`) — throws `permissionDenied` if refused.

## Gotchas

- Capture is capped at 4096 px/dimension and 120 fps; requested `width`/`height` are
  aspect-preserving **bounds**, never stretch instructions.
- Window captures use the window's native retina size (a 1200×864 window yields a 2400×1728 file).
- Recording auto-stops before exceeding the browser import size limit and emits a
  `capture-limit-reached` warning.
- The MP4 and sidecar must have different paths; the companion refuses otherwise.
