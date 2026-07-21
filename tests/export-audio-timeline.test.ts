import assert from "node:assert/strict";
import test from "node:test";
import { intersectTimelineAudio } from "../lib/export-audio-timeline.ts";

test("aligns a clip that crosses the beginning of a trimmed export", () => {
  assert.deepEqual(intersectTimelineAudio(4, 8, 2, 7, 6), {
    sourceStart: 5,
    sourceDuration: 5,
    outputStart: 0,
  });
});

test("delays an audio track relative to the trimmed output timeline", () => {
  assert.deepEqual(intersectTimelineAudio(10, 4, 1, 8, 8), {
    sourceStart: 1,
    sourceDuration: 4,
    outputStart: 2,
  });
});

test("excludes tracks outside the export and rejects invalid ranges", () => {
  assert.equal(intersectTimelineAudio(0, 2, 0, 5, 4), null);
  assert.equal(intersectTimelineAudio(0, Number.NaN, 0, 0, 4), null);
});
