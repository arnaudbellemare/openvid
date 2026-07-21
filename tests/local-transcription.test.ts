import assert from "node:assert/strict";
import test from "node:test";

import { transcriptionChunksToCaptionCues } from "../lib/local-transcription.ts";

test("converts bounded Whisper segments into editable caption cues", () => {
    const cues = transcriptionChunksToCaptionCues([
        { text: "  Hello   world. ", timestamp: [0.2, 1.8] },
        { text: "Second line", timestamp: [1.8, 4.2] },
    ], 5);

    assert.equal(cues.length, 2);
    assert.deepEqual(cues.map(({ startTime, endTime, text }) => ({ startTime, endTime, text })), [
        { startTime: 0.2, endTime: 1.8, text: "Hello world." },
        { startTime: 1.8, endTime: 4.2, text: "Second line" },
    ]);
});

test("sanitizes missing timestamps and falls back to complete transcript text", () => {
    const fallback = transcriptionChunksToCaptionCues([], 3, " Complete transcript ");
    assert.equal(fallback.length, 1);
    assert.equal(fallback[0].text, "Complete transcript");

    const malformed = transcriptionChunksToCaptionCues([
        { text: "Valid", timestamp: [null, null] },
        { text: "   ", timestamp: [0, 1] },
        { text: "Outside", timestamp: [9, 12] },
    ], 3);
    assert.equal(malformed.length, 1);
    assert.equal(malformed[0].text, "Valid");
    assert.equal(malformed[0].startTime, 0);
    assert.equal(malformed[0].endTime, 3);
});
