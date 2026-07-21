import type { CursorConfig, CursorFrame, CursorSample } from "@/types/cursor.types";
import type { VideoTrackClip } from "@/types/video-track.types";

const CLICK_EFFECT_SECONDS = 0.42;

function clamp01(value: number): number {
    return Math.min(1, Math.max(0, value));
}

function upperBound(samples: CursorSample[], time: number): number {
    let low = 0;
    let high = samples.length;
    while (low < high) {
        const middle = (low + high) >>> 1;
        if (samples[middle].time <= time) low = middle + 1;
        else high = middle;
    }
    return low;
}

export function getCursorFrame(samples: CursorSample[], time: number, config: CursorConfig): CursorFrame | null {
    if (!config.enabled || samples.length === 0 || !Number.isFinite(time)) return null;
    if (time < samples[0].time) {
        if (samples[0].time - time > 0.25) return null;
        const first = samples[0];
        return { x: first.x, y: first.y, visible: first.visible, pressed: first.pressed, clickAge: null };
    }

    const nextIndex = upperBound(samples, time);
    const previousIndex = Math.max(0, nextIndex - 1);
    const previous = samples[previousIndex];
    const next = samples[Math.min(samples.length - 1, nextIndex)];

    let x = previous.x;
    let y = previous.y;
    if (next !== previous && previous.visible && next.visible && next.time > previous.time) {
        const linearProgress = clamp01((time - previous.time) / (next.time - previous.time));
        const smoothProgress = linearProgress * linearProgress * (3 - 2 * linearProgress);
        const smoothing = clamp01(config.smoothing / 100);
        const progress = linearProgress + (smoothProgress - linearProgress) * smoothing;
        x = previous.x + (next.x - previous.x) * progress;
        y = previous.y + (next.y - previous.y) * progress;
    }

    let lastMovementTime = previous.time;
    for (let index = previousIndex; index > 0; index -= 1) {
        const current = samples[index];
        const earlier = samples[index - 1];
        if (Math.abs(current.x - earlier.x) > 0.0005 || Math.abs(current.y - earlier.y) > 0.0005) {
            lastMovementTime = current.time;
            break;
        }
        lastMovementTime = earlier.time;
    }

    let clickAge: number | null = null;
    if (config.clickEffect) {
        for (let index = previousIndex; index >= 0; index -= 1) {
            if (samples[index].pressed) {
                const age = time - samples[index].time;
                if (age <= CLICK_EFFECT_SECONDS) clickAge = Math.max(0, age);
                break;
            }
            if (time - samples[index].time > CLICK_EFFECT_SECONDS) break;
        }
    }

    const idleHidden = config.hideWhenIdle && time - lastMovementTime >= Math.max(0.25, config.idleTimeout);
    return {
        x: clamp01(x),
        y: clamp01(y),
        visible: previous.visible && !idleHidden,
        pressed: previous.pressed,
        clickAge,
    };
}

export function getCursorFrameForTimeline(clips: VideoTrackClip[], timelineTime: number, config: CursorConfig): CursorFrame | null {
    const clip = clips.find((candidate) => {
        const end = candidate.startTime + candidate.trimEnd - candidate.trimStart;
        return timelineTime >= candidate.startTime && timelineTime < end;
    });
    if (!clip?.cursorSamples?.length) return null;
    const sourceTime = clip.trimStart + (timelineTime - clip.startTime);
    return getCursorFrame(clip.cursorSamples, sourceTime, config);
}

export function mapCursorToCrop(frame: CursorFrame, crop?: { x: number; y: number; width: number; height: number }): CursorFrame {
    if (!crop) return frame;
    const width = Math.max(0.0001, crop.width / 100);
    const height = Math.max(0.0001, crop.height / 100);
    const x = (frame.x - crop.x / 100) / width;
    const y = (frame.y - crop.y / 100) / height;
    return { ...frame, x, y, visible: frame.visible && x >= 0 && x <= 1 && y >= 0 && y <= 1 };
}
