import assert from "node:assert/strict";
import test from "node:test";
import { parseNativeRecordingManifest } from "../lib/native-recording-manifest.ts";

test("validates and sanitizes native recording sidecars", () => {
  const manifest = parseNativeRecordingManifest({
    schemaVersion: 1,
    createdAt: 123,
    videoFile: "demo.mp4",
    width: 2560,
    height: 1440,
    frameRate: 60,
    interactions: [
      { id: "native_0", type: "click", time: 1.25, x: 0.4, y: 0.6, source: "native", targetHint: "other" },
      { id: "bad", type: "click", time: -1, x: 4, y: 0.5 },
    ],
    cursorSamples: [
      { t: 0, x: 0.1, y: 0.2, v: true, p: false },
      { t: 0.5, x: 0.4, y: 0.6, v: true, p: true },
      { t: -1, x: 5, y: 0, v: true, p: false },
    ],
    cursorEmbedded: false,
    keystrokes: [
      { t: 0.2, k: ["⌘", "K"] },
      { t: 0.4, k: ["Escape"] },
      { t: 0.5, k: ["A"] },
      { t: 0.6, k: ["secret"] },
    ],
  });
  assert.equal(manifest.videoFile, "demo.mp4");
  assert.equal(manifest.interactions.length, 1);
  assert.equal(manifest.interactions[0].source, "native");
  assert.equal(manifest.cursorSamples.length, 2);
  assert.equal(manifest.cursorSamples[1].pressed, true);
  assert.equal(manifest.cursorEmbedded, false);
  assert.deepEqual(manifest.keystrokes.map((event) => event.keys), [["⌘", "K"], ["Escape"]]);
});

test("rejects incompatible native recording sidecars", () => {
  assert.throws(() => parseNativeRecordingManifest({ schemaVersion: 2 }), /not supported/);
  assert.throws(() => parseNativeRecordingManifest({ schemaVersion: 1 }), /video file/);
});
