# OpenVid CLI

Record a macOS window or display straight to an MP4 + `.openvid.json` sidecar from
the shell — no browser, no `getDisplayMedia` permission prompt. This is the
scriptable / agent-friendly front end for the native ScreenCaptureKit companion
(`openvid-mac-capture`), and it produces the exact same file pair the in-app
recorder does, so results import into the editor unchanged.

## Requirements

- macOS 15+ and **Screen Recording** permission (System Settings → Privacy & Security).
- The native companion built once:

  ```bash
  swift build -c release --package-path native/macos
  ```

  The CLI auto-discovers the release/debug build in `native/macos/.build/`, or set
  `OPENVID_NATIVE_CAPTURE_BINARY` to an absolute path.

## Usage

```bash
node scripts/openvid-cli.mjs <command> [options]
# or, after `npm link` / install:  openvid <command>
```

Check everything is wired up:

```bash
openvid doctor
```

List capturable sources (get the ids/titles to target):

```bash
openvid list            # human-readable
openvid list --json     # machine-readable
```

### Record

`record` runs a supervisor that owns the capture and exposes a control socket.
Run it in the background, drive your demo, then stop it:

```bash
# start (background)
openvid record --window "Voice Commander" --out ~/Movies/demo.mp4 &

# ...perform the demo...

openvid status          # phase / source / output paths
openvid pause           # optional
openvid resume          # optional
openvid stop            # finalize the MP4 + sidecar
```

Or let it stop itself:

```bash
openvid record --display 1 --duration 30 --out ~/Movies/demo.mp4
```

### Selectors

| Flag | Meaning |
|------|---------|
| `--window <query>` | Match a window by "Application Title" substring (case-insensitive). Errors if ambiguous. |
| `--window-id <n>` | Exact window id from `list`. |
| `--display [n]` | Display n (1-based, default 1). |
| `--display-id <n>` | Exact display id from `list`. |

### Options

| Flag | Default | Meaning |
|------|---------|---------|
| `--out <path.mp4>` | `~/Movies/OpenVid/OpenVid-<ts>.mp4` | Output file; the sidecar is the same path with `.openvid.json`. |
| `--fps <24-120>` | `60` | Frame rate. |
| `--duration <sec>` | — | Auto-stop after N seconds. |
| `--mic` | off | Also capture the microphone. |
| `--no-system-audio` | on | Skip system audio. |
| `--embed-cursor` | off | Draw the cursor into the video instead of the sidecar track. |
| `--clicks` | off | Render click ripples into the video. |
| `--no-keystrokes` | on | Skip Cmd/Ctrl shortcut telemetry. |

## Notes

- Cursor and keystroke tracking need **Input Monitoring** permission; without it the
  companion transparently falls back to an embedded cursor and no keystroke track.
- Only one recording is active at a time; session state lives in `~/.openvid-cli/`.
- On `SIGTERM`/`SIGINT` the supervisor forwards a graceful `stop` so a killed
  background job still finalizes a valid MP4.
