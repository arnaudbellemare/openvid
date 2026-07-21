import type { AudioEnhancementConfig } from "@/types/audio.types";

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export function normalizeAudioEnhancementConfig(config?: Partial<AudioEnhancementConfig> | null): AudioEnhancementConfig {
    return {
        enabled: config?.enabled === true,
        noiseReduction: config?.noiseReduction !== false,
        voiceClarity: config?.voiceClarity !== false,
        loudnessNormalization: config?.loudnessNormalization !== false,
        intensity: clamp(Number.isFinite(config?.intensity) ? Number(config?.intensity) : 0.55, 0, 1),
    };
}

/** Builds a bounded FFmpeg audio-filter chain. Inputs never include user text. */
export function buildAudioEnhancementFilter(config?: Partial<AudioEnhancementConfig> | null): string {
    const normalized = normalizeAudioEnhancementConfig(config);
    if (!normalized.enabled) return "";

    const filters: string[] = [];
    if (normalized.noiseReduction) {
        const noiseReduction = (7 + normalized.intensity * 11).toFixed(1);
        const noiseFloor = (-44 + normalized.intensity * 10).toFixed(1);
        filters.push(`afftdn=nr=${noiseReduction}:nf=${noiseFloor}:tn=1`);
    }
    if (normalized.voiceClarity) {
        const ratio = (2 + normalized.intensity * 1.5).toFixed(2);
        const makeup = (1 + normalized.intensity * 2).toFixed(1);
        filters.push("highpass=f=75", "lowpass=f=15500");
        filters.push(`acompressor=threshold=-18dB:ratio=${ratio}:attack=20:release=250:makeup=${makeup}dB`);
    }
    if (normalized.loudnessNormalization) {
        filters.push("loudnorm=I=-16:TP=-1.5:LRA=11");
    }

    return filters.join(",");
}
