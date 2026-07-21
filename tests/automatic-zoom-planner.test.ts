import assert from "node:assert/strict";
import test from "node:test";
import { generateAutomaticZoomFragments } from "../lib/automatic-zoom-planner.ts";
import type { RecordingInteraction } from "../types/interaction.types.ts";

const click = (
  id: string,
  time: number,
  x: number,
  y: number,
  targetHint: RecordingInteraction["targetHint"] = "button"
): RecordingInteraction => ({
  id,
  type: "click",
  time,
  x,
  y,
  source: "browser-extension",
  targetHint,
});

test("clusters rapid nearby clicks into one intentional zoom", () => {
  const fragments = generateAutomaticZoomFragments([
    click("a", 2, 0.2, 0.3),
    click("b", 2.35, 0.23, 0.31),
    click("c", 2.7, 0.24, 0.33),
  ], 12);

  assert.equal(fragments.length, 1);
  assert.ok(fragments[0].endTime > 4);
  assert.ok(fragments[0].focusX >= 20 && fragments[0].focusX <= 25);
});

test("turns overlapping nearby targets into a cinematic camera move", () => {
  const fragments = generateAutomaticZoomFragments([
    click("a", 2, 0.2, 0.3),
    click("b", 3.1, 0.55, 0.45),
  ], 12);

  assert.equal(fragments.length, 1);
  assert.equal(fragments[0].movementEnabled, true);
  assert.equal(fragments[0].movementEndX, 55);
});

test("keeps distant actions separate and never overlaps fragments", () => {
  const fragments = generateAutomaticZoomFragments([
    click("a", 2, 0.1, 0.2),
    click("b", 3, 0.9, 0.8),
    click("c", 8, 0.5, 0.5, "input"),
  ], 14);

  assert.equal(fragments.length, 3);
  for (let index = 1; index < fragments.length; index += 1) {
    assert.ok(fragments[index - 1].endTime < fragments[index].startTime);
  }
  assert.equal(fragments[2].zoomLevel, 4.2);
});

test("rejects malformed and out-of-range telemetry", () => {
  const fragments = generateAutomaticZoomFragments([
    click("valid", 2, 0.5, 0.5),
    click("late", 20, 0.5, 0.5),
    click("outside", 3, -1, 0.5),
  ], 10);
  assert.equal(fragments.length, 1);
});
