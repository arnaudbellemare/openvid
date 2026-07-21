import assert from "node:assert/strict";
import test from "node:test";
import { DEFAULT_CAMERA_CONFIG, getCameraLayout } from "../types/camera.types.ts";

test("supports square, portrait, and landscape presenter layouts", () => {
  const square = getCameraLayout(DEFAULT_CAMERA_CONFIG, 1920, 1080);
  assert.equal(square.width, square.height);

  const portrait = getCameraLayout({
    ...DEFAULT_CAMERA_CONFIG,
    aspectRatio: "portrait",
    position: { x: 0.5, y: 0.5 },
  }, 1920, 1080);
  assert.ok(portrait.height > portrait.width);
  assert.ok(Math.abs(portrait.width / portrait.height - 3 / 4) < 0.001);

  const landscape = getCameraLayout({
    ...DEFAULT_CAMERA_CONFIG,
    aspectRatio: "landscape",
    position: { x: 0.5, y: 0.5 },
  }, 1920, 1080);
  assert.ok(landscape.width > landscape.height);
  assert.ok(Math.abs(landscape.width / landscape.height - 16 / 9) < 0.001);
});

test("keeps presenter layouts inside the canvas and circles square", () => {
  const clamped = getCameraLayout({
    ...DEFAULT_CAMERA_CONFIG,
    aspectRatio: "landscape",
    size: 0.4,
    position: { x: 1, y: 1 },
  }, 800, 450);
  assert.ok(clamped.left >= 0 && clamped.top >= 0);
  assert.ok(clamped.left + clamped.width <= 800);
  assert.ok(clamped.top + clamped.height <= 450);

  const circle = getCameraLayout({
    ...DEFAULT_CAMERA_CONFIG,
    shape: "circle",
    aspectRatio: "portrait",
  }, 800, 450);
  assert.equal(circle.width, circle.height);
});
