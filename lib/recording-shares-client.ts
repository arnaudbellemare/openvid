"use client";

import { createClient } from "@/utils/supabase/client";
import { SHARE_BUCKET } from "@/lib/recording-shares";
import type { PublishShareOptions, RecordingShare } from "@/types/share.types";

function parseApiError(value: unknown, fallback: string): string {
    return typeof value === "object" && value !== null && "error" in value && typeof value.error === "string" ? value.error : fallback;
}

export async function listRecordingShares(): Promise<RecordingShare[]> {
    const response = await fetch("/api/shares", { cache: "no-store" });
    const value = await response.json() as unknown;
    if (!response.ok) throw new Error(parseApiError(value, "Could not load shares."));
    return typeof value === "object" && value !== null && "shares" in value && Array.isArray(value.shares) ? value.shares as RecordingShare[] : [];
}

export async function revokeRecordingShare(id: string): Promise<void> {
    const response = await fetch(`/api/shares/${encodeURIComponent(id)}`, { method: "DELETE" });
    const value = await response.json() as unknown;
    if (!response.ok) throw new Error(parseApiError(value, "Could not revoke share."));
}

export async function publishRecordingShare({
    blob,
    durationSeconds,
    options,
    onUploadProgress,
    onPublishing,
}: {
    blob: Blob;
    durationSeconds: number | null;
    options: PublishShareOptions;
    onUploadProgress?: (progress: number) => void;
    onPublishing?: () => void;
}): Promise<RecordingShare> {
    const supabase = createClient();
    if (!supabase) throw new Error("Hosted sharing is not configured.");
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) throw new Error("Sign in to publish a review link.");
    const id = crypto.randomUUID();
    const storagePath = `${session.user.id}/${id}.mp4`;
    const endpoint = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/upload/resumable`;
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!anonKey || !process.env.NEXT_PUBLIC_SUPABASE_URL) throw new Error("Hosted sharing is not configured.");

    const { Upload } = await import("tus-js-client");

    await new Promise<void>((resolve, reject) => {
        const upload = new Upload(blob, {
            endpoint,
            retryDelays: [0, 1_000, 3_000, 5_000, 10_000],
            headers: { authorization: `Bearer ${session.access_token}`, apikey: anonKey, "x-upsert": "false" },
            uploadDataDuringCreation: true,
            removeFingerprintOnSuccess: true,
            chunkSize: 6 * 1024 * 1024,
            metadata: { bucketName: SHARE_BUCKET, objectName: storagePath, contentType: "video/mp4", cacheControl: "3600" },
            onError: (error) => reject(error),
            onProgress: (uploaded, total) => onUploadProgress?.(total > 0 ? uploaded / total : 0),
            onSuccess: () => resolve(),
        });
        upload.findPreviousUploads().then((previous) => {
            if (previous[0]) upload.resumeFromPreviousUpload(previous[0]);
            upload.start();
        }).catch(reject);
    });

    try {
        onPublishing?.();
        const response = await fetch("/api/shares", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
                id,
                title: options.title,
                storagePath,
                fileSize: blob.size,
                durationSeconds,
                expirationDays: options.expirationDays,
                allowDownloads: options.allowDownloads,
            }),
        });
        const value = await response.json() as unknown;
        if (!response.ok) throw new Error(parseApiError(value, "Could not publish share."));
        if (typeof value !== "object" || value === null || !("share" in value)) throw new Error("Published share response is invalid.");
        return value.share as RecordingShare;
    } catch (error) {
        await supabase.storage.from(SHARE_BUCKET).remove([storagePath]).catch(() => undefined);
        throw error;
    }
}
