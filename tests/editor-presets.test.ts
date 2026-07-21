import assert from "node:assert/strict";
import test from "node:test";
import { applyEditorPreset, createEditorPreset, parseEditorPreset, serializeEditorPreset } from "../lib/editor-presets.ts";
import { createInitialEditorState } from "../types/editor-state.types.ts";

test("round-trips a versioned presentation preset", () => {
    const state = createInitialEditorState({ padding: 24, roundedCorners: 18, selectedWallpaper: 7, masterVolume: 1.25, captionConfig: { ...createInitialEditorState().captionConfig, fontSize: 64, animation: "fade" } });
    const restored = parseEditorPreset(serializeEditorPreset(createEditorPreset("Product launch", state, new Date("2026-07-18T12:00:00.000Z"))));
    assert.equal(restored.name, "Product launch");
    assert.equal(restored.settings.padding, 24);
    assert.equal(restored.settings.captionConfig.fontSize, 64);
    assert.equal(restored.settings.captionConfig.animation, "fade");
});

test("applies presentation settings without replacing timeline content", () => {
    const current = createInitialEditorState({
        padding: 3,
        captionCues: [{ id: "cue", startTime: 1, endTime: 2, text: "Keep me" }],
        zoomFragments: [{ id: "zoom", startTime: 1, endTime: 3, zoomLevel: 50, speed: 50, focusX: 0.5, focusY: 0.5 }],
        audioTracks: [{ id: "track", audioId: "audio", name: "Music", startTime: 0, duration: 5, volume: 1, loop: false }],
    });
    const applied = applyEditorPreset(current, createEditorPreset("Clean", createInitialEditorState({ padding: 28, masterVolume: 0.8 })));
    assert.equal(applied.padding, 28);
    assert.equal(applied.masterVolume, 0.8);
    assert.deepEqual(applied.captionCues, current.captionCues);
    assert.deepEqual(applied.zoomFragments, current.zoomFragments);
    assert.deepEqual(applied.audioTracks, current.audioTracks);
});

test("rejects incompatible files and bounds unsafe values", () => {
    assert.throws(() => parseEditorPreset({ schemaVersion: 99 }), /version/i);
    const preset = createEditorPreset("Bounded", createInitialEditorState());
    const parsed = parseEditorPreset({ ...preset, settings: { ...preset.settings, padding: 50_000, masterVolume: -20, selectedImageUrl: "blob:expired" } });
    assert.equal(parsed.settings.padding, 100);
    assert.equal(parsed.settings.masterVolume, 0);
    assert.equal(parsed.settings.selectedImageUrl, "");
});

test("repairs malformed nested preset settings instead of passing crashable values", () => {
    const preset = createEditorPreset("Malformed", createInitialEditorState());
    const parsed = parseEditorPreset({
        ...preset,
        settings: {
            ...preset.settings,
            captionConfig: null,
            cursorConfig: null,
            mockupConfig: null,
            cameraConfig: { enabled: "yes", position: null, size: 50_000 },
            imageTransform: { scale: -10, rotateX: Number.POSITIVE_INFINITY },
        },
    });

    assert.deepEqual(parsed.settings.captionConfig, createInitialEditorState().captionConfig);
    assert.deepEqual(parsed.settings.cursorConfig, createInitialEditorState().cursorConfig);
    assert.deepEqual(parsed.settings.mockupConfig, createInitialEditorState().mockupConfig);
    assert.equal(parsed.settings.cameraConfig?.enabled, false);
    assert.equal(parsed.settings.cameraConfig?.size, 1);
    assert.deepEqual(parsed.settings.cameraConfig?.position, { x: 0.88, y: 0.88 });
    assert.equal(parsed.settings.imageTransform.scale, 0.05);
    assert.equal(parsed.settings.imageTransform.rotateX, createInitialEditorState().imageTransform.rotateX);
});
