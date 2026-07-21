import assert from "node:assert/strict";
import test from "node:test";
import { calculateAspectRatio } from "../lib/video-upload-cache.ts";

test("stores aspect ratios in editor-compatible colon notation", () => {
    assert.equal(calculateAspectRatio(1920, 1080), "16:9");
    assert.equal(calculateAspectRatio(1080, 1920), "9:16");
    assert.equal(calculateAspectRatio(1024, 1024), "1:1");
    assert.equal(calculateAspectRatio(0, 1080), "auto");
});
