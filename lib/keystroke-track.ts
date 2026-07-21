import type { KeystrokeConfig, KeystrokeEvent } from "@/types/keystroke.types";
import type { VideoTrackClip } from "@/types/video-track.types";

export interface VisibleKeystroke extends KeystrokeEvent {
    age: number;
    opacity: number;
}

export function getVisibleKeystrokes(
    events: KeystrokeEvent[],
    time: number,
    config: KeystrokeConfig,
    maximum = 3
): VisibleKeystroke[] {
    if (!config.enabled || !Number.isFinite(time) || config.linger <= 0) return [];
    const visible: VisibleKeystroke[] = [];
    for (let index = events.length - 1; index >= 0 && visible.length < maximum; index -= 1) {
        const event = events[index];
        if (event.time > time) continue;
        const age = time - event.time;
        if (age > config.linger) break;
        const fadeStart = config.linger * 0.72;
        const opacity = age <= fadeStart ? 1 : Math.max(0, 1 - (age - fadeStart) / Math.max(0.05, config.linger - fadeStart));
        visible.push({ ...event, age, opacity });
    }
    return visible.reverse();
}

export function getVisibleKeystrokesForTimeline(
    clips: VideoTrackClip[],
    timelineTime: number,
    config: KeystrokeConfig
): VisibleKeystroke[] {
    const clip = clips.find((candidate) => {
        const end = candidate.startTime + candidate.trimEnd - candidate.trimStart;
        return timelineTime >= candidate.startTime && timelineTime < end;
    });
    if (!clip?.keystrokes?.length) return [];
    const sourceTime = clip.trimStart + (timelineTime - clip.startTime);
    return getVisibleKeystrokes(clip.keystrokes, sourceTime, config);
}
