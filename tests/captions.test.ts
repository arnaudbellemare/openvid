import assert from "node:assert/strict";
import test from "node:test";
import { getActiveCaptionCue, getCaptionAnimationState, normalizeCaptionCues, parseCaptionText } from "../lib/captions.ts";

test("parses SRT and WebVTT cues into safe timeline captions", () => {
    const cues = parseCaptionText(`WEBVTT\n\n00:00:01.000 --> 00:00:02.500 align:center\nHello <b>world</b>\n\n2\n00:03,000 --> 00:04,250\nSecond line`);
    assert.deepEqual(cues.map((cue) => [cue.startTime, cue.endTime, cue.text]), [
        [1, 2.5, "Hello world"],
        [3, 4.25, "Second line"],
    ]);
});

test("accepts a WebVTT cue immediately after its header", () => {
    const cues = parseCaptionText("WEBVTT\n00:00.500 --> 00:01.500\nReady");
    assert.deepEqual(cues.map((cue) => [cue.startTime, cue.endTime, cue.text]), [[0.5, 1.5, "Ready"]]);
});

test("normalizes malformed, empty, and out-of-range captions", () => {
    const cues = normalizeCaptionCues([
        { id: "late", startTime: 9, endTime: 12, text: " Late " },
        { id: "bad", startTime: 2, endTime: 1, text: "bad" },
        { id: "empty", startTime: 0, endTime: 1, text: "  " },
    ], 10);
    assert.deepEqual(cues, [{ id: "late", startTime: 9, endTime: 10, text: "Late" }]);
});

test("looks up active cues and produces bounded animation state", () => {
    const cue = { id: "a", startTime: 1, endTime: 3, text: "Hello" };
    assert.equal(getActiveCaptionCue([cue], 2)?.id, "a");
    assert.equal(getActiveCaptionCue([cue], 3), null);
    const state = getCaptionAnimationState(cue, 1.05, "pop");
    assert.ok(state.opacity > 0 && state.opacity < 1);
    assert.ok(state.scale >= 0.92 && state.scale <= 1);
});
