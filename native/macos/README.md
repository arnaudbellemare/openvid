# Recorder macOS capture companion

Native ScreenCaptureKit recording for macOS 15 and newer. It captures a display or window directly to MP4 with system audio, optional microphone audio, cursor rendering, and global click telemetry.

Build:

```bash
swift build -c release --package-path native/macos
```

List sources:

```bash
.build/release/openvid-mac-capture list
```

Start a recording by passing a JSON request. The companion accepts newline-delimited commands on stdin:

- `pause` suspends video, system audio, microphone audio, and click telemetry.
- `resume` continues recording and removes the paused interval from every media timestamp.
- `stop` finalizes the MP4 and sidecar.

It emits `recording-paused` and `recording-resumed` JSON events so a controller can keep its UI synchronized. The companion writes the video and an `.openvid.json` sidecar that can be selected together in the Recorder editor.

Example request:

```bash
.build/release/openvid-mac-capture record '{
  "sourceType": "display",
  "displayId": 1,
  "outputPath": "/Users/me/Movies/demo.mp4",
  "manifestPath": "/Users/me/Movies/demo.openvid.json",
  "width": 3840,
  "height": 2160,
  "fps": 60,
  "systemAudio": true,
  "microphone": true,
  "showsCursor": true,
  "showsClicks": false,
  "cursorTrack": true,
  "keystrokes": true
}'
```

Requested dimensions are treated as aspect-preserving bounds, never as stretching instructions. Capture is capped at 4096 pixels per dimension and 120 fps. If ScreenCaptureKit stops unexpectedly but AVAssetWriter can finalize a valid partial MP4, the companion preserves both files and emits `recording-recovered` before reporting the capture error.

With `cursorTrack` enabled, the system cursor is omitted from the MP4 and recorded as compact, pause-aware position samples in the sidecar. If Input Monitoring is unavailable, the companion safely falls back to a cursor embedded in the video instead of producing a cursorless recording.

With `keystrokes` enabled, the sidecar records only Command/Control shortcuts and named control or navigation keys. It never decodes typed text, ignores auto-repeat, rejects Option-only printable input, and suppresses capture whenever macOS Secure Event Input is active. Keystroke timestamps share the same pause-adjusted media timeline as video and cursor samples.
