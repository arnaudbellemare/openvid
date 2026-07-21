import assert from "node:assert/strict";
import test from "node:test";
import { getCursorFrame, getCursorFrameForTimeline, mapCursorToCrop } from "../lib/cursor-track.ts";
import { DEFAULT_CURSOR_CONFIG, type CursorSample } from "../types/cursor.types.ts";

const samples: CursorSample[] = [
    { time: 0, x: 0.1, y: 0.2, visible: true, pressed: false },
    { time: 1, x: 0.5, y: 0.6, visible: true, pressed: true },
    { time: 1.1, x: 0.5, y: 0.6, visible: true, pressed: false },
];

test("interpolates cursor motion and exposes a bounded click pulse", () => {
    const frame = getCursorFrame(samples, 0.5, DEFAULT_CURSOR_CONFIG);
    assert.ok(frame);
    assert.ok(frame.x > 0.25 && frame.x < 0.35);

    const click = getCursorFrame(samples, 1.2, DEFAULT_CURSOR_CONFIG);
    assert.ok(click?.clickAge !== null);
    assert.equal(getCursorFrame(samples, 2, DEFAULT_CURSOR_CONFIG)?.clickAge, null);
});

test("shows an initial sample within a sub-frame startup offset", () => {
    const frame = getCursorFrame(
        [{ time: 0.01, x: 0.4, y: 0.5, visible: true, pressed: false }],
        0,
        DEFAULT_CURSOR_CONFIG
    );
    assert.equal(frame?.visible, true);
    assert.equal(frame?.x, 0.4);
});

test("maps source cursor samples through clips, trims, and crops", () => {
    const frame = getCursorFrameForTimeline([{
        id: "clip", libraryVideoId: "video", name: "Demo", startTime: 4,
        duration: 2, trimStart: 1, trimEnd: 2, cursorSamples: samples,
    }], 4.05, DEFAULT_CURSOR_CONFIG);
    assert.ok(frame);
    const cropped = mapCursorToCrop(frame, { x: 25, y: 25, width: 50, height: 50 });
    assert.ok(cropped.x >= 0 && cropped.x <= 1);
    assert.ok(cropped.y >= 0 && cropped.y <= 1);
});

test("hides cursor outside the source crop", () => {
    const cropped = mapCursorToCrop(
        { x: 0.9, y: 0.9, visible: true, pressed: false, clickAge: null },
        { x: 0, y: 0, width: 50, height: 50 }
    );
    assert.equal(cropped.visible, false);
});
