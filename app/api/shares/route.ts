import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/utils/supabase/server";
import {
    calculateShareExpiration,
    containsMp4FileTypeBox,
    mapShareRow,
    SHARE_BUCKET,
    validateShareCreateRequest,
} from "@/lib/recording-shares";

const MAX_REQUEST_BYTES = 16 * 1024;
const ORPHAN_GRACE_MS = 60 * 60 * 1000;

type StorageObject = {
    name: string;
    created_at?: string;
    metadata?: Record<string, unknown> | null;
};

async function getAuthenticatedClient() {
    const supabase = await createClient();
    if (!supabase) return { supabase: null, user: null };
    const { data: { user } } = await supabase.auth.getUser();
    return { supabase, user };
}

function storedObjectDetails(object: StorageObject): { size: number | null; mimeType: string | null } {
    const metadata = object.metadata;
    const rawSize = metadata?.size ?? metadata?.contentLength;
    const size = typeof rawSize === "number" ? rawSize : typeof rawSize === "string" ? Number(rawSize) : NaN;
    const rawMimeType = metadata?.mimetype ?? metadata?.contentType;
    return {
        size: Number.isSafeInteger(size) && size > 0 ? size : null,
        mimeType: typeof rawMimeType === "string" ? rawMimeType.toLowerCase().split(";", 1)[0] : null,
    };
}

type ServerSupabaseClient = NonNullable<Awaited<ReturnType<typeof createClient>>>;

async function hasMp4FileTypeBox(supabase: ServerSupabaseClient, storagePath: string): Promise<boolean> {
    const { data, error } = await supabase.storage.from(SHARE_BUCKET).createSignedUrl(storagePath, 60);
    if (error || !data?.signedUrl) return false;
    const response = await fetch(data.signedUrl, { headers: { range: "bytes=0-65535" }, cache: "no-store" });
    if (!response.ok || !response.body) return false;
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let byteLength = 0;
    try {
        while (byteLength < 65_536) {
            const { done, value } = await reader.read();
            if (done) break;
            const chunk = value.subarray(0, 65_536 - byteLength);
            chunks.push(chunk);
            byteLength += chunk.length;
        }
    } finally {
        await reader.cancel().catch(() => undefined);
    }
    const bytes = new Uint8Array(byteLength);
    let offset = 0;
    for (const chunk of chunks) {
        bytes.set(chunk, offset);
        offset += chunk.length;
    }
    return containsMp4FileTypeBox(bytes);
}

async function cleanupStaleShareObjects(supabase: ServerSupabaseClient, ownerId: string) {
    try {
        const [{ data: objects }, { data: shares }] = await Promise.all([
            supabase.storage.from(SHARE_BUCKET).list(ownerId, {
                limit: 100,
                sortBy: { column: "created_at", order: "asc" },
            }),
            supabase.from("recording_shares")
                .select("storage_path,expires_at,revoked_at")
                .eq("owner_id", ownerId)
                .limit(1_000),
        ]);
        if (!objects || !shares) return;
        const now = Date.now();
        const livePaths = new Set(shares
            .filter((share) => !share.revoked_at && (!share.expires_at || Date.parse(share.expires_at) > now))
            .map((share) => share.storage_path));
        const stalePaths = (objects as StorageObject[])
            .filter((object) => {
                const createdAt = Date.parse(object.created_at ?? "");
                return Number.isFinite(createdAt)
                    && createdAt <= now - ORPHAN_GRACE_MS
                    && !livePaths.has(`${ownerId}/${object.name}`);
            })
            .map((object) => `${ownerId}/${object.name}`);
        if (stalePaths.length > 0) await supabase.storage.from(SHARE_BUCKET).remove(stalePaths);
    } catch {
        // Cleanup is best-effort and must not make otherwise valid share requests fail.
    }
}

export async function GET() {
    const { supabase, user } = await getAuthenticatedClient();
    if (!supabase) return NextResponse.json({ error: "Hosted sharing is not configured." }, { status: 503 });
    if (!user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    const { data, error } = await supabase
        .from("recording_shares")
        .select("id,title,created_at,expires_at,revoked_at,allow_downloads,file_size,duration_seconds")
        .order("created_at", { ascending: false })
        .limit(50);
    if (error) return NextResponse.json({ error: "Could not load shares." }, { status: 500 });
    await cleanupStaleShareObjects(supabase, user.id);
    return NextResponse.json({ shares: (data ?? []).map(mapShareRow) });
}

export async function POST(request: NextRequest) {
    const length = Number(request.headers.get("content-length") ?? 0);
    if (length > MAX_REQUEST_BYTES) return NextResponse.json({ error: "Request is too large." }, { status: 413 });
    const { supabase, user } = await getAuthenticatedClient();
    if (!supabase) return NextResponse.json({ error: "Hosted sharing is not configured." }, { status: 503 });
    if (!user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });

    try {
        const payload = validateShareCreateRequest(await request.json(), user.id);
        const { data: objects, error: storageError } = await supabase.storage
            .from(SHARE_BUCKET)
            .list(user.id, { search: `${payload.id}.mp4`, limit: 2 });
        const storedObject = (objects as StorageObject[] | null)?.find((object) => object.name === `${payload.id}.mp4`);
        const storedDetails = storedObject ? storedObjectDetails(storedObject) : null;
        const validMp4 = !storageError && !!storedObject
            && storedDetails?.size === payload.fileSize
            && storedDetails.mimeType === "video/mp4"
            && await hasMp4FileTypeBox(supabase, payload.storagePath);
        if (!validMp4) {
            if (storedObject) await supabase.storage.from(SHARE_BUCKET).remove([payload.storagePath]);
            return NextResponse.json({ error: "Uploaded video could not be verified." }, { status: 409 });
        }
        const { data, error } = await supabase.rpc("create_recording_share", {
            share_id: payload.id,
            share_title: payload.title,
            share_storage_path: payload.storagePath,
            share_file_size: payload.fileSize,
            share_duration_seconds: payload.durationSeconds,
            share_allow_downloads: payload.allowDownloads,
            share_expires_at: calculateShareExpiration(payload.expirationDays),
        }).single();
        if (error || !data) {
            await supabase.storage.from(SHARE_BUCKET).remove([payload.storagePath]);
            if (error?.message?.includes("active_share_limit")) {
                return NextResponse.json({ error: "Revoke an existing link before publishing another." }, { status: 429 });
            }
            return NextResponse.json({ error: "Could not publish share." }, { status: 500 });
        }
        await cleanupStaleShareObjects(supabase, user.id);
        return NextResponse.json({ share: mapShareRow(data as Parameters<typeof mapShareRow>[0]) }, { status: 201 });
    } catch (error) {
        return NextResponse.json({ error: error instanceof Error ? error.message : "Invalid share request." }, { status: 400 });
    }
}
