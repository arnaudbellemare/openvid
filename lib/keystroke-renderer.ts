import type { KeystrokeConfig } from "@/types/keystroke.types";
import type { VisibleKeystroke } from "@/lib/keystroke-track";

function roundedRect(context: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, radius: number) {
    const r = Math.min(radius, width / 2, height / 2);
    context.beginPath();
    context.moveTo(x + r, y);
    context.lineTo(x + width - r, y);
    context.quadraticCurveTo(x + width, y, x + width, y + r);
    context.lineTo(x + width, y + height - r);
    context.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
    context.lineTo(x + r, y + height);
    context.quadraticCurveTo(x, y + height, x, y + height - r);
    context.lineTo(x, y + r);
    context.quadraticCurveTo(x, y, x + r, y);
    context.closePath();
}

export function drawKeystrokesToCanvas(
    context: CanvasRenderingContext2D,
    events: VisibleKeystroke[],
    config: KeystrokeConfig,
    canvasWidth: number,
    canvasHeight: number
): void {
    if (!config.enabled || events.length === 0) return;
    const fontSize = Math.max(15, canvasHeight * 0.026 * config.size / 100);
    const keyHeight = fontSize * 1.85;
    const keyGap = fontSize * 0.3;
    const rowGap = fontSize * 0.38;
    const totalHeight = events.length * keyHeight + (events.length - 1) * rowGap;
    let y = config.position === "top" ? canvasHeight * 0.065 : canvasHeight * 0.935 - totalHeight;

    context.save();
    context.font = `600 ${fontSize}px Inter, -apple-system, BlinkMacSystemFont, sans-serif`;
    context.textAlign = "center";
    context.textBaseline = "middle";

    for (const event of events) {
        const widths = event.keys.map((key) => Math.max(keyHeight, context.measureText(key).width + fontSize * 1.1));
        const rowWidth = widths.reduce((sum, width) => sum + width, 0) + keyGap * (widths.length - 1);
        let x = (canvasWidth - rowWidth) / 2;
        context.globalAlpha = event.opacity;
        for (let index = 0; index < event.keys.length; index += 1) {
            const width = widths[index];
            context.save();
            context.shadowColor = "rgba(0,0,0,.38)";
            context.shadowBlur = fontSize * 0.45;
            context.shadowOffsetY = fontSize * 0.16;
            roundedRect(context, x, y, width, keyHeight, fontSize * 0.42);
            context.fillStyle = `rgba(15, 15, 18, ${config.backgroundOpacity / 100})`;
            context.fill();
            context.shadowColor = "transparent";
            context.lineWidth = Math.max(1, fontSize * 0.055);
            context.strokeStyle = "rgba(255,255,255,.24)";
            context.stroke();
            context.fillStyle = "white";
            context.fillText(event.keys[index], x + width / 2, y + keyHeight / 2 + fontSize * 0.02);
            context.restore();
            x += width + keyGap;
        }
        y += keyHeight + rowGap;
    }
    context.restore();
}
