import type { RemotionCompositionId } from "@/remotion/registry";

const ENDPOINT = "/api/remotion/render";

export interface RemotionRenderOptions {
    compositionId: RemotionCompositionId;
    props: Record<string, unknown>;
    durationInFrames: number;
    width: number;
    height: number;
    fps: number;
}

interface RenderResult {
    id: string;
    cached: boolean;
    durationInFrames: number;
    fps: number;
}

// Renders a composition through the local render service and returns the finished
// clip as a File, ready to go into the video library like any other upload.
export async function renderRemotionClip(options: RemotionRenderOptions): Promise<File> {
    const response = await fetch(ENDPOINT, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(options),
    });
    const body = await response.json().catch(() => ({})) as { error?: string } & RenderResult;
    if (!response.ok) {
        throw new Error(body.error || `Remotion render failed (${response.status}).`);
    }

    const file = await fetch(`${ENDPOINT}?id=${encodeURIComponent(body.id)}`, { cache: "no-store" });
    if (!file.ok) throw new Error("The rendered title could not be downloaded.");
    const blob = await file.blob();
    if (blob.size < 1) throw new Error("The rendered title was empty.");

    return new File([blob], `${options.compositionId}-${body.id.slice(0, 8)}.mp4`, { type: "video/mp4" });
}

// Overlay compositions render to a transparent, animated WebM. Returned as a data
// URL so the resulting canvas element survives reloads (a blob: URL would not).
export async function renderRemotionOverlay(options: RemotionRenderOptions): Promise<string> {
    const response = await fetch(ENDPOINT, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(options),
    });
    const body = await response.json().catch(() => ({})) as { error?: string } & RenderResult;
    if (!response.ok) throw new Error(body.error || `Remotion render failed (${response.status}).`);

    const file = await fetch(`${ENDPOINT}?id=${encodeURIComponent(body.id)}`, { cache: "no-store" });
    if (!file.ok) throw new Error("The rendered overlay could not be downloaded.");
    const blob = await file.blob();
    if (blob.size < 1) throw new Error("The rendered overlay was empty.");

    return await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error("The rendered overlay could not be read."));
        reader.readAsDataURL(blob);
    });
}

export async function isRemotionRenderAvailable(): Promise<boolean> {
    try {
        // A deliberately invalid composition still proves the route is reachable and
        // local; a 503 means rendering is disabled for this session.
        const response = await fetch(ENDPOINT, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ compositionId: "__probe__" }),
        });
        return response.status !== 503;
    } catch {
        return false;
    }
}
