import { createHash, randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, readdir, rename, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { REMOTION_COMPOSITIONS, REMOTION_FPS, isRemotionCompositionId } from "@/remotion/registry";

// Renders a Remotion composition to MP4 on the local machine so the clip can be
// composited into a normal Recorder export. Mirrors the native-capture route:
// loopback-only, no auth surface, results cached on disk.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const CACHE_ROOT = join(tmpdir(), "openvid-remotion");
const MAX_BODY_BYTES = 64 * 1024;
const MAX_DURATION_FRAMES = 30 * 60; // 60s at 30fps — title cards, not feature films.

function isLoopbackHostname(value: string): boolean {
    const hostname = value.replace(/^\[|\]$/g, "").toLowerCase();
    return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1";
}

function isAuthorized(request: Request): boolean {
    const target = new URL(request.url);
    if (!isLoopbackHostname(target.hostname) && process.env.OPENVID_REMOTION_RENDER !== "1") return false;
    const origin = request.headers.get("origin");
    if (!origin) return true;
    try {
        const source = new URL(origin);
        if (source.host === target.host) return true;
        return isLoopbackHostname(source.hostname) && isLoopbackHostname(target.hostname) && source.port === target.port;
    } catch {
        return false;
    }
}

function json(data: unknown, init?: ResponseInit): Response {
    return Response.json(data, { ...init, headers: { "cache-control": "no-store", ...init?.headers } });
}

function errorResponse(message: string, status = 400): Response {
    return json({ error: message }, { status });
}

interface RenderRequest {
    compositionId: string;
    props: Record<string, unknown>;
    durationInFrames: number;
    width: number;
    height: number;
    fps: number;
}

function parseRenderRequest(body: Record<string, unknown>): RenderRequest | null {
    const compositionId = body.compositionId;
    if (!isRemotionCompositionId(compositionId)) return null;
    const props = body.props && typeof body.props === "object" && !Array.isArray(body.props)
        ? (body.props as Record<string, unknown>)
        : {};
    const clamp = (value: unknown, min: number, max: number, fallback: number) => {
        const parsed = Number(value);
        if (!Number.isFinite(parsed)) return fallback;
        return Math.max(min, Math.min(max, Math.round(parsed)));
    };
    const durationInFrames = clamp(
        body.durationInFrames,
        1,
        MAX_DURATION_FRAMES,
        REMOTION_COMPOSITIONS[compositionId].defaultDurationInFrames,
    );
    return {
        compositionId,
        props,
        durationInFrames,
        width: clamp(body.width, 16, 4096, 1920),
        height: clamp(body.height, 16, 4096, 1080),
        fps: clamp(body.fps, 1, 120, REMOTION_FPS),
    };
}

// Identical inputs must map to the same file so scrubbing/re-exporting is free.
function isOverlay(id: RenderRequest["compositionId"]): boolean {
    return REMOTION_COMPOSITIONS[id as keyof typeof REMOTION_COMPOSITIONS].kind === "overlay";
}

function extensionFor(id: RenderRequest["compositionId"]): "webm" | "mp4" {
    // Overlays render to VP8 WebM with an alpha channel so they can be composited
    // over the recording; clips render to H.264 MP4 for the video track.
    return isOverlay(id) ? "webm" : "mp4";
}

function cacheKey(request: RenderRequest): string {
    return createHash("sha256")
        .update(JSON.stringify({
            // Bump when the output format for a composition changes, so results
            // rendered by an older scheme cannot be served from cache.
            v: 2,
            format: extensionFor(request.compositionId),
            id: request.compositionId,
            props: request.props,
            d: request.durationInFrames,
            w: request.width,
            h: request.height,
            fps: request.fps,
        }))
        .digest("hex")
        .slice(0, 32);
}

// Bundling is the expensive step; keep one bundle per server process.
declare global {
    var __openvidRemotionBundle: Promise<string> | undefined;
    var __openvidRemotionBundleKey: string | undefined;
    var __openvidRemotionRenders: Map<string, Promise<string>> | undefined;
}

function createBundle(): Promise<string> {
    return (async () => {
        const { bundle } = await import(/* turbopackIgnore: true */ "@remotion/bundler");
        return bundle({
            entryPoint: join(process.cwd(), "remotion/index.ts"),
            // Point at a dedicated (empty) public dir. Remotion copies publicDir into
            // every bundle, and the app's own public/ is ~136MB of wallpapers that no
            // composition uses — copying it per render fills the disk.
            publicDir: join(process.cwd(), "remotion/public"),
        });
    })();
}

// Fingerprint the composition sources so a bundle is reused until something in
// remotion/ actually changes. Rebundling on every render would re-copy the whole
// bundle each time; never rebundling would pin compositions to first-render state.
async function compositionFingerprint(): Promise<string> {
    const root = join(process.cwd(), "remotion");
    const stack = [root];
    const parts: string[] = [];
    while (stack.length) {
        const dir = stack.pop() as string;
        const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
        for (const entry of entries) {
            const full = join(dir, entry.name);
            if (entry.isDirectory()) {
                if (entry.name !== "public" && entry.name !== "node_modules") stack.push(full);
                continue;
            }
            const info = await stat(full).catch(() => null);
            if (info) parts.push(`${full}:${info.mtimeMs}:${info.size}`);
        }
    }
    return createHash("sha256").update(parts.sort().join("|")).digest("hex").slice(0, 16);
}

async function getBundle(): Promise<string> {
    const fingerprint = await compositionFingerprint();
    if (globalThis.__openvidRemotionBundleKey !== fingerprint) {
        globalThis.__openvidRemotionBundleKey = fingerprint;
        globalThis.__openvidRemotionBundle = createBundle();
    }
    globalThis.__openvidRemotionBundle ||= createBundle();
    return globalThis.__openvidRemotionBundle;
}

function inflightRenders(): Map<string, Promise<string>> {
    globalThis.__openvidRemotionRenders ||= new Map();
    return globalThis.__openvidRemotionRenders;
}

// Overlay compositions render to a transparent, animated WebM so they keep their
// motion when composited over the recording as a timed canvas element.
async function renderOverlayToFile(request: RenderRequest, outputPath: string): Promise<string> {
    const [{ selectComposition, renderMedia }, serveUrl] = await Promise.all([
        import(/* turbopackIgnore: true */ "@remotion/renderer"),
        getBundle(),
    ]);
    const composition = await selectComposition({
        serveUrl,
        id: request.compositionId,
        inputProps: request.props,
    });
    await renderMedia({
        composition: {
            ...composition,
            width: request.width,
            height: request.height,
            fps: request.fps,
            durationInFrames: request.durationInFrames,
        },
        serveUrl,
        // VP8 + yuva420p is the combination that preserves alpha through WebM and
        // decodes with transparency in Chrome's <video> element.
        codec: "vp8",
        pixelFormat: "yuva420p",
        imageFormat: "png",
        outputLocation: outputPath,
        inputProps: request.props,
    });
    return outputPath;
}

async function renderToFile(request: RenderRequest, outputPath: string): Promise<string> {
    const [{ selectComposition, renderMedia }, serveUrl] = await Promise.all([
        import(/* turbopackIgnore: true */ "@remotion/renderer"),
        getBundle(),
    ]);
    const composition = await selectComposition({
        serveUrl,
        id: request.compositionId,
        inputProps: request.props,
    });
    await renderMedia({
        composition: {
            ...composition,
            width: request.width,
            height: request.height,
            fps: request.fps,
            durationInFrames: request.durationInFrames,
        },
        serveUrl,
        codec: "h264",
        outputLocation: outputPath,
        inputProps: request.props,
    });
    return outputPath;
}

// The cache is keyed on "the file exists", so a half-written render must never
// occupy the final path. Render to a private temp file and publish it with a
// rename, which is atomic within a directory; drop the temp file if it fails.
async function renderToCache(request: RenderRequest, outputPath: string): Promise<string> {
    // Keep the real extension: the renderer validates it against the codec. The
    // uuid keeps the temp name outside the hex-only ids that GET can address.
    const partialPath = join(CACHE_ROOT, `${randomUUID()}.part.${extensionFor(request.compositionId)}`);
    const run = isOverlay(request.compositionId) ? renderOverlayToFile : renderToFile;
    try {
        await run(request, partialPath);
        await rename(partialPath, outputPath);
        return outputPath;
    } catch (cause) {
        await rm(partialPath, { force: true }).catch(() => undefined);
        throw cause;
    }
}

export async function POST(request: Request): Promise<Response> {
    if (process.platform === "win32") return errorResponse("Remotion rendering is not supported on this platform.", 503);
    if (!isAuthorized(request)) return errorResponse("Remotion rendering is only available to local Recorder sessions.", 503);

    let body: Record<string, unknown>;
    try {
        const raw = await request.text();
        if (new TextEncoder().encode(raw).byteLength > MAX_BODY_BYTES) return errorResponse("Render request is too large.", 413);
        const parsed = JSON.parse(raw) as unknown;
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return errorResponse("Expected a JSON object request body.");
        body = parsed as Record<string, unknown>;
    } catch {
        return errorResponse("Expected a JSON request body.");
    }

    const renderRequest = parseRenderRequest(body);
    if (!renderRequest) return errorResponse("Unknown composition or invalid render options.");

    const key = cacheKey(renderRequest);
    const extension = extensionFor(renderRequest.compositionId);
    const outputPath = join(CACHE_ROOT, `${key}.${extension}`);

    try {
        await mkdir(CACHE_ROOT, { recursive: true, mode: 0o700 });
        const cached = await stat(outputPath).catch(() => null);
        if (cached && cached.size > 0) {
            return json({ id: key, cached: true, kind: extension, durationInFrames: renderRequest.durationInFrames, fps: renderRequest.fps });
        }

        // Collapse concurrent identical requests onto one render.
        const pending = inflightRenders();
        let job = pending.get(key);
        if (!job) {
            job = renderToCache(renderRequest, outputPath).finally(() => pending.delete(key));
            pending.set(key, job);
        }
        await job;

        return json({ id: key, cached: false, kind: extension, durationInFrames: renderRequest.durationInFrames, fps: renderRequest.fps }, { status: 201 });
    } catch (cause) {
        const message = cause instanceof Error ? cause.message : "Remotion render failed.";
        return errorResponse(message, 500);
    }
}

export async function GET(request: Request): Promise<Response> {
    if (!isAuthorized(request)) return errorResponse("Remotion rendering is only available to local Recorder sessions.", 503);
    const id = new URL(request.url).searchParams.get("id");
    if (!id || !/^[a-f0-9]{8,64}$/.test(id)) return errorResponse("Invalid render id.");

    const mp4Path = join(CACHE_ROOT, `${id}.mp4`);
    const webmPath = join(CACHE_ROOT, `${id}.webm`);
    let outputPath = mp4Path;
    let info = await stat(mp4Path).catch(() => null);
    if (!info || info.size < 1) {
        outputPath = webmPath;
        info = await stat(webmPath).catch(() => null);
    }
    if (!info || info.size < 1) return errorResponse("Render not found.", 404);
    const isWebm = outputPath === webmPath;

    const stream = Readable.toWeb(createReadStream(outputPath)) as ReadableStream;
    return new Response(stream, {
        headers: {
            "content-type": isWebm ? "video/webm" : "video/mp4",
            "content-length": String(info.size),
            "content-disposition": `inline; filename="remotion-${id}.${isWebm ? "webm" : "mp4"}"`,
            "cache-control": "no-store",
            "x-content-type-options": "nosniff",
        },
    });
}
