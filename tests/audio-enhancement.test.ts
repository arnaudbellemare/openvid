import assert from "node:assert/strict";
import test from "node:test";

import { buildAudioEnhancementFilter, normalizeAudioEnhancementConfig } from "../lib/audio-enhancement.ts";

test("keeps Studio Audio disabled unless explicitly enabled", () => {
    assert.equal(buildAudioEnhancementFilter(), "");
    assert.equal(buildAudioEnhancementFilter({ enabled: false, noiseReduction: true }), "");
});

test("builds a deterministic local speech-cleanup chain", () => {
    const filter = buildAudioEnhancementFilter({
        enabled: true,
        noiseReduction: true,
        voiceClarity: true,
        loudnessNormalization: true,
        intensity: 0.5,
    });

    assert.match(filter, /^afftdn=/);
    assert.match(filter, /highpass=f=75/);
    assert.match(filter, /acompressor=/);
    assert.match(filter, /loudnorm=I=-16:TP=-1.5:LRA=11$/);
    assert.doesNotMatch(filter, /undefined|NaN/);
});

test("normalizes malformed settings and supports independent processors", () => {
    const normalized = normalizeAudioEnhancementConfig({ enabled: true, intensity: 9 });
    assert.equal(normalized.intensity, 1);

    assert.equal(
        buildAudioEnhancementFilter({
            enabled: true,
            noiseReduction: false,
            voiceClarity: false,
            loudnessNormalization: true,
            intensity: -3,
        }),
        "loudnorm=I=-16:TP=-1.5:LRA=11",
    );
});
