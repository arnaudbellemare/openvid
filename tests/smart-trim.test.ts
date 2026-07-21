import assert from "node:assert/strict";
import test from "node:test";
import {
  buildSmartTrimAudioTracks,
  buildSmartTrimClips,
  mapBoundaryThroughCuts,
  mapTimeThroughCuts,
  normalizeCutRanges,
  planSmartTrim,
  type AudioEnergyWindow,
} from "../lib/smart-trim.ts";

function energyTrack(segments: Array<{ start: number; end: number; rms: number }>): AudioEnergyWindow[] {
  return segments.flatMap((segment) => {
    const windows: AudioEnergyWindow[] = [];
    for (let start = segment.start; start < segment.end - 1e-6; start += 0.05) {
      windows.push({ start, end: Math.min(segment.end, start + 0.05), rms: segment.rms });
    }
    return windows;
  });
}

test("removes sustained dead sections while preserving speech padding", () => {
  const windows = energyTrack([
    { start: 0, end: 1, rms: 0.0001 },
    { start: 1, end: 3, rms: 0.2 },
    { start: 3, end: 4.4, rms: 0.0001 },
    { start: 4.4, end: 6, rms: 0.16 },
    { start: 6, end: 7, rms: 0.0001 },
  ]);
  const plan = planSmartTrim(windows, 0, 7, { minimumSilence: 0.75, padding: 0.15, sensitivity: 0.65 });
  assert.equal(plan.cuts.length, 3);
  assert.ok(plan.cuts[0].end > 0.8 && plan.cuts[0].end < 1);
  assert.ok(plan.cuts[1].start > 3 && plan.cuts[1].end < 4.4);
  assert.ok(plan.removedDuration > 2.5);
  assert.ok(plan.keeps.every((range) => range.end > range.start));
});

test("collapses effect boundaries inside cuts to the compressed cut start", () => {
  const cuts = [{ start: 2, end: 4 }, { start: 7, end: 8 }];
  assert.equal(mapBoundaryThroughCuts(1, cuts), 1);
  assert.equal(mapBoundaryThroughCuts(3, cuts), 2);
  assert.equal(mapBoundaryThroughCuts(5, cuts), 3);
  assert.equal(mapBoundaryThroughCuts(7.5, cuts), 5);
  assert.equal(mapBoundaryThroughCuts(9, cuts), 6);
});

test("merges cuts that would leave unusably short timeline slices", () => {
  assert.deepEqual(normalizeCutRanges([
    { start: 0.05, end: 1 },
    { start: 1.05, end: 2 },
    { start: 2.95, end: 3.9 },
  ], 0, 4), [
    { start: 0, end: 2 },
    { start: 2.95, end: 4 },
  ]);
});

test("ignores natural speech pauses and never deletes an entirely silent clip", () => {
  const briefPause = energyTrack([
    { start: 0, end: 2, rms: 0.2 },
    { start: 2, end: 2.35, rms: 0.0001 },
    { start: 2.35, end: 4, rms: 0.18 },
  ]);
  assert.equal(planSmartTrim(briefPause, 0, 4).cuts.length, 0);

  const allSilent = energyTrack([{ start: 0, end: 3, rms: 0.00001 }]);
  const plan = planSmartTrim(allSilent, 0, 3);
  assert.deepEqual(plan.cuts, []);
  assert.deepEqual(plan.keeps, [{ start: 0, end: 3 }]);
});

test("builds contiguous non-destructive clips and maps downstream time", () => {
  const base = { id: "clip-a", startTime: 5, trimStart: 10, trimEnd: 20, name: "Demo" };
  let id = 0;
  const clips = buildSmartTrimClips(base, [
    { start: 10, end: 12 },
    { start: 14, end: 17 },
    { start: 18, end: 20 },
  ], () => `generated-${++id}`);
  assert.deepEqual(clips.map((clip) => [clip.id, clip.startTime, clip.trimStart, clip.trimEnd]), [
    ["clip-a", 5, 10, 12],
    ["generated-1", 7, 14, 17],
    ["generated-2", 10, 18, 20],
  ]);
  assert.equal(mapTimeThroughCuts(4, [{ start: 2, end: 3 }]), 3);
  assert.equal(mapTimeThroughCuts(2.5, [{ start: 2, end: 3 }]), null);
});

test("ripple-deletes cuts from audio tracks while preserving source offsets", () => {
  let id = 0;
  const tracks = buildSmartTrimAudioTracks([
    { id: "music", startTime: 0, duration: 10, trimStart: 5, name: "Music" },
    { id: "sting", startTime: 12, duration: 2, name: "Sting" },
  ], [
    { start: 2, end: 4 },
    { start: 7, end: 8 },
  ], () => `audio-${++id}`);

  assert.deepEqual(tracks.map((track) => [track.id, track.startTime, track.duration, track.trimStart]), [
    ["music", 0, 2, 5],
    ["audio-1", 2, 3, 9],
    ["audio-2", 5, 2, 13],
    ["sting", 9, 2, undefined],
  ]);
});
