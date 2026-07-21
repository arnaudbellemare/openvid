import type { CaptionCue } from "@/types/caption.types";
import type { TranscriptionChunk } from "@/types/transcription.types";
import type { VideoTrackClip } from "@/types/video-track.types";

export const TRANSCRIPTION_SAMPLE_RATE = 16_000;
export const MAX_TRANSCRIPTION_SECONDS = 60 * 60;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export function transcriptionChunksToCaptionCues(
    chunks: TranscriptionChunk[],
    duration: number,
    fallbackText = "",
): CaptionCue[] {
    const safeDuration = clamp(Number.isFinite(duration) ? duration : 0, 0, MAX_TRANSCRIPTION_SECONDS);
    const source = chunks.length > 0
        ? chunks
        : fallbackText.trim()
            ? [{ text: fallbackText, timestamp: [0, safeDuration] as [number, number] }]
            : [];

    return source.slice(0, 1_000).flatMap((chunk, index) => {
        const text = chunk.text.replace(/\s+/g, " ").trim().slice(0, 500);
        if (!text) return [];
        const rawStart = chunk.timestamp?.[0];
        const rawEnd = chunk.timestamp?.[1];
        const startTime = clamp(typeof rawStart === "number" ? rawStart : 0, 0, safeDuration);
        const endTime = clamp(
            typeof rawEnd === "number" ? rawEnd : Math.min(safeDuration, startTime + 3),
            Math.min(safeDuration, startTime + 0.08),
            safeDuration,
        );
        if (endTime <= startTime) return [];
        return [{ id: `transcript-${index}-${Math.round(startTime * 1000)}`, startTime, endTime, text }];
    });
}

function resampleMono(buffer: AudioBuffer, sourceStart: number, sourceEnd: number, speed: number): Float32Array {
    const startFrame = clamp(Math.floor(sourceStart * buffer.sampleRate), 0, buffer.length);
    const endFrame = clamp(Math.ceil(sourceEnd * buffer.sampleRate), startFrame, buffer.length);
    const sourceFrames = endFrame - startFrame;
    if (sourceFrames <= 0) return new Float32Array(0);

    const safeSpeed = clamp(speed || 1, 0.1, 8);
    const targetLength = Math.max(1, Math.round((sourceFrames / buffer.sampleRate / safeSpeed) * TRANSCRIPTION_SAMPLE_RATE));
    const output = new Float32Array(targetLength);
    const channels = Array.from({ length: buffer.numberOfChannels }, (_, index) => buffer.getChannelData(index));
    const sourcePerTarget = (buffer.sampleRate * safeSpeed) / TRANSCRIPTION_SAMPLE_RATE;

    for (let targetIndex = 0; targetIndex < targetLength; targetIndex++) {
        const sourcePosition = startFrame + targetIndex * sourcePerTarget;
        const lower = Math.min(endFrame - 1, Math.floor(sourcePosition));
        const upper = Math.min(endFrame - 1, lower + 1);
        const fraction = sourcePosition - lower;
        let sample = 0;
        for (const channel of channels) sample += channel[lower] + (channel[upper] - channel[lower]) * fraction;
        output[targetIndex] = clamp(sample / Math.max(1, channels.length), -1, 1);
    }
    return output;
}

async function decodeBlob(context: AudioContext, blob: Blob): Promise<AudioBuffer> {
    return context.decodeAudioData(await blob.arrayBuffer());
}

export async function buildTimelineTranscriptionAudio({
    clips,
    clipBlobs,
    fallbackBlob,
    speed = 1,
    signal,
}: {
    clips: VideoTrackClip[];
    clipBlobs: Map<string, Blob>;
    fallbackBlob: Blob | null;
    speed?: number;
    signal?: AbortSignal;
}): Promise<{ samples: Float32Array; duration: number }> {
    const context = new AudioContext();
    try {
        if (signal?.aborted) throw new DOMException("Transcription cancelled", "AbortError");
        const orderedClips = [...clips].sort((a, b) => a.startTime - b.startTime);
        if (orderedClips.length === 0) {
            if (!fallbackBlob) throw new Error("No recording is available to transcribe.");
            const buffer = await decodeBlob(context, fallbackBlob);
            const duration = Math.min(buffer.duration / speed, MAX_TRANSCRIPTION_SECONDS);
            return { samples: resampleMono(buffer, 0, duration * speed, speed), duration };
        }

        const duration = Math.min(
            orderedClips.reduce((max, clip) => Math.max(max, (clip.startTime + clip.trimEnd - clip.trimStart) / speed), 0),
            MAX_TRANSCRIPTION_SECONDS,
        );
        const output = new Float32Array(Math.ceil(duration * TRANSCRIPTION_SAMPLE_RATE));
        const decoded = new Map<string, AudioBuffer>();

        for (const clip of orderedClips) {
            if (signal?.aborted) throw new DOMException("Transcription cancelled", "AbortError");
            const blob = clipBlobs.get(clip.libraryVideoId) ?? fallbackBlob;
            if (!blob) continue;
            let buffer = decoded.get(clip.libraryVideoId);
            if (!buffer) {
                buffer = await decodeBlob(context, blob);
                decoded.set(clip.libraryVideoId, buffer);
            }
            const samples = resampleMono(buffer, clip.trimStart, clip.trimEnd, speed);
            const offset = Math.max(0, Math.round((clip.startTime / speed) * TRANSCRIPTION_SAMPLE_RATE));
            const writable = Math.min(samples.length, output.length - offset);
            for (let index = 0; index < writable; index++) output[offset + index] += samples[index];
        }

        for (let index = 0; index < output.length; index++) output[index] = clamp(output[index], -1, 1);
        return { samples: output, duration };
    } finally {
        await context.close().catch(() => undefined);
    }
}
