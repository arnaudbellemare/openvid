import type { CaptionAnimation, CaptionCue } from "@/types/caption.types";

const MAX_CAPTION_CUES = 5_000;
const MAX_CAPTION_TEXT = 500;
const MIN_CUE_DURATION = 0.08;

function parseTimestamp(value: string): number | null {
    const normalized = value.trim().replace(",", ".");
    const parts = normalized.split(":");
    if (parts.length < 2 || parts.length > 3) return null;
    const seconds = Number(parts.pop());
    const minutes = Number(parts.pop());
    const hours = parts.length ? Number(parts.pop()) : 0;
    if (![hours, minutes, seconds].every(Number.isFinite) || minutes < 0 || seconds < 0) return null;
    return hours * 3600 + minutes * 60 + seconds;
}

function plainCaptionText(value: string): string {
    return value
        .replace(/<br\s*\/?>/gi, "\n")
        .replace(/<[^>]*>/g, "")
        .replace(/&nbsp;/gi, " ")
        .replace(/&amp;/gi, "&")
        .replace(/&lt;/gi, "<")
        .replace(/&gt;/gi, ">")
        .replace(/&quot;/gi, '"')
        .replace(/&#39;/gi, "'")
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean)
        .join("\n")
        .slice(0, MAX_CAPTION_TEXT);
}

export function normalizeCaptionCues(cues: CaptionCue[], duration = Number.POSITIVE_INFINITY): CaptionCue[] {
    const safeDuration = Number.isFinite(duration) ? Math.max(0, duration) : Number.POSITIVE_INFINITY;
    return cues
        .filter((cue) => Number.isFinite(cue.startTime) && Number.isFinite(cue.endTime))
        .map((cue) => ({
            ...cue,
            startTime: Math.max(0, Math.min(safeDuration, cue.startTime)),
            endTime: Math.max(0, Math.min(safeDuration, cue.endTime)),
            text: plainCaptionText(cue.text),
        }))
        .filter((cue) => cue.text.length > 0 && cue.endTime - cue.startTime >= MIN_CUE_DURATION)
        .sort((a, b) => a.startTime - b.startTime || a.endTime - b.endTime)
        .slice(0, MAX_CAPTION_CUES);
}

export function parseCaptionText(input: string, duration = Number.POSITIVE_INFINITY): CaptionCue[] {
    const source = input
        .replace(/^\uFEFF/, "")
        .replace(/\r\n?/g, "\n")
        .replace(/^WEBVTT[^\n]*\n+/i, "")
        .trim();
    if (!source) return [];
    const blocks = source.split(/\n{2,}/);
    const cues: CaptionCue[] = [];

    for (const block of blocks) {
        if (cues.length >= MAX_CAPTION_CUES) break;
        const lines = block.split("\n").map((line) => line.trimEnd());
        if (!lines.length || /^WEBVTT(?:\s|$)/i.test(lines[0]) || /^(NOTE|STYLE|REGION)(?:\s|$)/i.test(lines[0])) continue;
        const timingIndex = lines.findIndex((line) => line.includes("-->"));
        if (timingIndex < 0) continue;
        const [rawStart, rawEndWithSettings] = lines[timingIndex].split("-->", 2);
        const rawEnd = rawEndWithSettings?.trim().split(/\s+/)[0] ?? "";
        const startTime = parseTimestamp(rawStart);
        const endTime = parseTimestamp(rawEnd);
        if (startTime === null || endTime === null) continue;
        const text = plainCaptionText(lines.slice(timingIndex + 1).join("\n"));
        if (!text) continue;
        cues.push({ id: crypto.randomUUID(), startTime, endTime, text });
    }

    return normalizeCaptionCues(cues, duration);
}

export function getActiveCaptionCue(cues: CaptionCue[], time: number): CaptionCue | null {
    return cues.find((cue) => cue.text.trim().length > 0 && time >= cue.startTime && time < cue.endTime) ?? null;
}

export function getCaptionAnimationState(
    cue: CaptionCue,
    time: number,
    animation: CaptionAnimation
): { opacity: number; scale: number } {
    if (animation === "none") return { opacity: 1, scale: 1 };
    const fadeDuration = Math.min(0.18, Math.max(0.06, (cue.endTime - cue.startTime) / 4));
    const enter = Math.max(0, Math.min(1, (time - cue.startTime) / fadeDuration));
    const exit = Math.max(0, Math.min(1, (cue.endTime - time) / fadeDuration));
    const opacity = Math.min(enter, exit);
    if (animation === "fade") return { opacity, scale: 1 };
    const eased = 1 - Math.pow(1 - enter, 3);
    return { opacity, scale: 0.92 + eased * 0.08 };
}
