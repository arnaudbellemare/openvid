import type { CursorConfig, CursorFrame } from "@/types/cursor.types";

const ARROW_POINTS: Array<[number, number]> = [
    [0, 0], [0, 26], [6.8, 20], [12.2, 31], [17.2, 28.5], [11.8, 18], [21, 18],
];

export function drawCursorToCanvas(
    context: CanvasRenderingContext2D,
    frame: CursorFrame,
    config: CursorConfig,
    contentX: number,
    contentY: number,
    contentWidth: number,
    contentHeight: number
): void {
    if (!frame.visible || !config.enabled) return;
    const x = contentX + frame.x * contentWidth;
    const y = contentY + frame.y * contentHeight;
    const size = Math.max(14, Math.min(contentWidth, contentHeight) * 0.045 * config.size / 100);
    const scale = size / 31;

    context.save();
    context.filter = "none";
    if (frame.clickAge !== null) {
        const progress = Math.min(1, frame.clickAge / 0.42);
        context.beginPath();
        context.arc(x, y, size * (0.25 + progress * 0.95), 0, Math.PI * 2);
        context.strokeStyle = `rgba(0, 163, 255, ${0.9 * (1 - progress)})`;
        context.lineWidth = Math.max(2, size * 0.09);
        context.stroke();
    }

    context.translate(x, y);
    context.scale(scale, scale);
    if (frame.pressed) context.scale(0.88, 0.88);
    context.beginPath();
    ARROW_POINTS.forEach(([pointX, pointY], index) => {
        if (index === 0) context.moveTo(pointX, pointY);
        else context.lineTo(pointX, pointY);
    });
    context.closePath();
    context.shadowColor = "rgba(0, 0, 0, 0.55)";
    context.shadowBlur = 3.5;
    context.shadowOffsetY = 1.5;
    context.fillStyle = "white";
    context.fill();
    context.shadowColor = "transparent";
    context.lineWidth = 2.1;
    context.lineJoin = "round";
    context.strokeStyle = "rgba(10, 10, 12, 0.95)";
    context.stroke();
    context.restore();
}
