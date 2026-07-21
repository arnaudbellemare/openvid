import assert from "node:assert/strict";
import test from "node:test";
import { getVisibleKeystrokes, getVisibleKeystrokesForTimeline } from "../lib/keystroke-track.ts";
import { DEFAULT_KEYSTROKE_CONFIG } from "../types/keystroke.types.ts";

const events = [
    { time: 1, keys: ["⌘", "K"] },
    { time: 1.4, keys: ["⌘", "P"] },
    { time: 2, keys: ["Escape"] },
];

test("returns recent keystrokes in timeline order with fade state", () => {
    const visible = getVisibleKeystrokes(events, 2.1, DEFAULT_KEYSTROKE_CONFIG);
    assert.deepEqual(visible.map((event) => event.keys.at(-1)), ["K", "P", "Escape"]);
    assert.equal(visible[2].opacity, 1);
    assert.ok(visible[0].opacity < 1);
});

test("maps a trimmed clip timeline back to source keystrokes", () => {
    const visible = getVisibleKeystrokesForTimeline([{
        id: "clip", libraryVideoId: "video", name: "Demo", startTime: 10,
        duration: 4, trimStart: 1, trimEnd: 3, keystrokes: events,
    }], 10.45, DEFAULT_KEYSTROKE_CONFIG);
    assert.deepEqual(visible.map((event) => event.keys.at(-1)), ["K", "P"]);
});

test("never leaks events outside their configured display window", () => {
    assert.deepEqual(getVisibleKeystrokes(events, 10, DEFAULT_KEYSTROKE_CONFIG), []);
});
