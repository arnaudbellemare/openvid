import { getCaptionAnimationState } from "@/lib/captions";
import type { CaptionConfig, CaptionCue } from "@/types/caption.types";

function colorWithOpacity(color: string, opacity: number): string {
    const hex = color.match(/^#([0-9a-f]{6})$/i)?.[1];
    if (!hex) return color;
    const value = Number.parseInt(hex, 16);
    return `rgba(${value >> 16}, ${(value >> 8) & 255}, ${value & 255}, ${Math.max(0, Math.min(1, opacity))})`;
}

function wrapCaptionText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
    const lines: string[] = [];
    for (const paragraph of text.split("\n")) {
        const words = paragraph.trim().split(/\s+/).filter(Boolean);
        let line = "";
        for (const word of words) {
            const candidate = line ? `${line} ${word}` : word;
            if (line && ctx.measureText(candidate).width > maxWidth) {
                lines.push(line);
                line = word;
            } else {
                line = candidate;
            }
        }
        if (line) lines.push(line);
    }
    return lines.slice(0, 4);
}

function roundedRect(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, radius: number) {
    const safeRadius = Math.min(radius, width / 2, height / 2);
    ctx.beginPath();
    ctx.roundRect(x, y, width, height, safeRadius);
}

export function drawCaptionToCanvas(
    ctx: CanvasRenderingContext2D,
    cue: CaptionCue | null,
    config: CaptionConfig,
    canvasWidth: number,
    canvasHeight: number,
    time: number
): void {
    if (!cue || !config.enabled) return;
    const referenceSize = Math.min(canvasWidth, canvasHeight);
    const fontSize = config.fontSize * (referenceSize / 1080);
    const lineHeight = fontSize * 1.24;
    const maxTextWidth = canvasWidth * (config.maxWidth / 100);
    const paddingX = fontSize * 0.52;
    const paddingY = fontSize * 0.28;
    const state = getCaptionAnimationState(cue, time, config.animation);

    ctx.save();
    ctx.font = `${config.fontWeight} ${fontSize}px ${config.fontFamily}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const lines = wrapCaptionText(ctx, cue.text, maxTextWidth - paddingX * 2);
    if (!lines.length) {
        ctx.restore();
        return;
    }
    const textWidth = Math.min(maxTextWidth, Math.max(...lines.map((line) => ctx.measureText(line).width)) + paddingX * 2);
    const boxHeight = lines.length * lineHeight + paddingY * 2;
    const centerY = config.position === "top"
        ? canvasHeight * 0.12 + boxHeight / 2
        : config.position === "center"
            ? canvasHeight / 2
            : canvasHeight * 0.88 - boxHeight / 2;

    ctx.globalAlpha = state.opacity;
    ctx.translate(canvasWidth / 2, centerY);
    ctx.scale(state.scale, state.scale);
    ctx.shadowColor = "rgba(0,0,0,0.32)";
    ctx.shadowBlur = fontSize * 0.24;
    ctx.shadowOffsetY = fontSize * 0.08;
    ctx.fillStyle = colorWithOpacity(config.backgroundColor, config.backgroundOpacity);
    roundedRect(ctx, -textWidth / 2, -boxHeight / 2, textWidth, boxHeight, fontSize * 0.28);
    ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.fillStyle = config.textColor;
    lines.forEach((line, index) => {
        const y = (index - (lines.length - 1) / 2) * lineHeight;
        ctx.fillText(line, 0, y);
    });
    ctx.restore();
}
