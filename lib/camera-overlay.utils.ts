import { getCameraLayout } from "@/types/camera.types";
import type { CameraConfig } from "@/types/camera.types";
import { drawRoundedRect } from "@/lib/canvas.utils";

export async function drawCameraOverlayToCtx(
    ctx: CanvasRenderingContext2D,
    canvasWidth: number,
    canvasHeight: number,
    camVideo: HTMLVideoElement | null,
    mainVideo: HTMLVideoElement | null,
    cameraConfig: CameraConfig | null,
) {
    if (!camVideo || !cameraConfig || !cameraConfig.enabled) return;
    if (!camVideo.videoWidth || !camVideo.videoHeight) return;

    if (mainVideo && camVideo.paused) {
        const targetTime = Math.min(mainVideo.currentTime, Math.max(0, camVideo.duration - 0.1));
        if (Math.abs(camVideo.currentTime - targetTime) > 0.05) {
            try {
                camVideo.currentTime = targetTime;
                await new Promise<void>((resolve) => {
                    const timeoutId = setTimeout(() => {
                        camVideo.removeEventListener("seeked", onSeeked);
                        resolve();
                    }, 2000);
                    const onSeeked = () => {
                        camVideo.removeEventListener("seeked", onSeeked);
                        const checkReady = setInterval(() => {
                            if (camVideo.readyState >= 2) {
                                clearInterval(checkReady);
                                clearTimeout(timeoutId);
                                resolve();
                            }
                        }, 10);
                    };
                    camVideo.addEventListener("seeked", onSeeked);
                });
            } catch (e) {
                console.warn("Camera seek failed:", e);
            }
        }
    }

    const { width: drawWidth, height: drawHeight, left: drawX, top: drawY } = getCameraLayout(cameraConfig, canvasWidth, canvasHeight);
    if (drawWidth <= 0 || drawHeight <= 0) return;

    const shortSide = Math.min(canvasWidth, canvasHeight);
    const sizePercent = cameraConfig.size * 100;
    const sizeMultiplier = 0.5 + (sizePercent - 20) / 40;

    const targetAspect = drawWidth / drawHeight;
    const sourceAspect = camVideo.videoWidth / camVideo.videoHeight;
    const sourceWidth = sourceAspect > targetAspect
        ? camVideo.videoHeight * targetAspect
        : camVideo.videoWidth;
    const sourceHeight = sourceAspect > targetAspect
        ? camVideo.videoHeight
        : camVideo.videoWidth / targetAspect;
    const sx = (camVideo.videoWidth - sourceWidth) / 2;
    const sy = (camVideo.videoHeight - sourceHeight) / 2;

    ctx.save();
    ctx.shadowColor = "rgba(0, 0, 0, 0.55)";
    ctx.shadowBlur = shortSide * 0.02;
    ctx.shadowOffsetY = shortSide * 0.008;

    if (cameraConfig.shape === "circle") {
        const centerX = drawX + drawWidth / 2;
        const centerY = drawY + drawHeight / 2;
        const radius = Math.min(drawWidth, drawHeight) / 2;
        ctx.beginPath();
        ctx.arc(centerX, centerY, radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowColor = "transparent";
        ctx.shadowBlur = 0;
        ctx.shadowOffsetY = 0;
        ctx.beginPath();
        ctx.arc(centerX, centerY, radius, 0, Math.PI * 2);
        ctx.clip();
    } else {
        const radius = cameraConfig.shape === "squircle"
            ? Math.round(85 * sizeMultiplier)
            : Math.round(6 * sizeMultiplier);
        drawRoundedRect(ctx, drawX, drawY, drawWidth, drawHeight, radius);
        ctx.fill();
        ctx.shadowColor = "transparent";
        ctx.shadowBlur = 0;
        ctx.shadowOffsetY = 0;
        drawRoundedRect(ctx, drawX, drawY, drawWidth, drawHeight, radius);
        ctx.clip();
    }

    if (camVideo.readyState >= 2) {
        if (cameraConfig.mirror) {
            ctx.translate(drawX + drawWidth, drawY);
            ctx.scale(-1, 1);
            ctx.drawImage(camVideo, sx, sy, sourceWidth, sourceHeight, 0, 0, drawWidth, drawHeight);
        } else {
            ctx.drawImage(camVideo, sx, sy, sourceWidth, sourceHeight, drawX, drawY, drawWidth, drawHeight);
        }
    }
    ctx.restore();
}
