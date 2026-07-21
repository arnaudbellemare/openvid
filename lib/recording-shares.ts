import type { RecordingShare, ShareExpirationDays } from "../types/share.types.ts";

export const SHARE_BUCKET = "recording-shares";
export const MAX_SHARE_FILE_SIZE = 2 * 1024 * 1024 * 1024;
export const ALLOWED_SHARE_EXPIRATIONS = [1, 7, 30, null] as const;

export function containsMp4FileTypeBox(bytes: Uint8Array): boolean {
    for (let offset = 0; offset + 8 <= bytes.length;) {
        const size = ((bytes[offset] << 24) | (bytes[offset + 1] << 16) | (bytes[offset + 2] << 8) | bytes[offset + 3]) >>> 0;
        const type = String.fromCharCode(bytes[offset + 4], bytes[offset + 5], bytes[offset + 6], bytes[offset + 7]);
        if (type === "ftyp") return size >= 8 && offset + size <= bytes.length;
        if (size < 8 || offset + size > bytes.length) return false;
        offset += size;
    }
    return false;
}

type ShareRow = {
    id: string;
    title: string;
    created_at: string;
    expires_at: string | null;
    revoked_at: string | null;
    allow_downloads: boolean;
    file_size: number;
    duration_seconds: number | null;
};

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isUuid(value: unknown): value is string {
    return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

export function normalizeShareTitle(value: unknown): string {
    if (typeof value !== "string") throw new Error("A share title is required.");
    const title = value.trim().replace(/\s+/g, " ").slice(0, 120);
    if (!title) throw new Error("A share title is required.");
    return title;
}

export function normalizeExpiration(value: unknown): ShareExpirationDays {
    if (value === null) return null;
    if (value === 1 || value === 7 || value === 30) return value;
    throw new Error("Share expiration is invalid.");
}

export function validateShareCreateRequest(value: unknown, userId: string): {
    id: string;
    title: string;
    storagePath: string;
    fileSize: number;
    durationSeconds: number | null;
    expirationDays: ShareExpirationDays;
    allowDownloads: boolean;
} {
    if (!isRecord(value)) throw new Error("Share request is invalid.");
    if (!isUuid(value.id)) throw new Error("Share id is invalid.");
    const expectedPath = `${userId}/${value.id}.mp4`;
    if (value.storagePath !== expectedPath) throw new Error("Share storage path is invalid.");
    if (typeof value.fileSize !== "number" || !Number.isSafeInteger(value.fileSize) || value.fileSize <= 0 || value.fileSize > MAX_SHARE_FILE_SIZE) {
        throw new Error("Share video size is invalid.");
    }
    const durationSeconds = value.durationSeconds === null || value.durationSeconds === undefined
        ? null
        : typeof value.durationSeconds === "number" && Number.isFinite(value.durationSeconds) && value.durationSeconds > 0 && value.durationSeconds <= 86_400
            ? value.durationSeconds
            : null;
    return {
        id: value.id,
        title: normalizeShareTitle(value.title),
        storagePath: expectedPath,
        fileSize: value.fileSize,
        durationSeconds,
        expirationDays: normalizeExpiration(value.expirationDays),
        allowDownloads: value.allowDownloads === true,
    };
}

export function calculateShareExpiration(days: ShareExpirationDays, now = new Date()): string | null {
    return days === null ? null : new Date(now.getTime() + days * 86_400_000).toISOString();
}

export function mapShareRow(row: ShareRow): RecordingShare {
    return {
        id: row.id,
        title: row.title,
        createdAt: row.created_at,
        expiresAt: row.expires_at,
        revokedAt: row.revoked_at,
        allowDownloads: row.allow_downloads,
        fileSize: Number(row.file_size),
        durationSeconds: row.duration_seconds === null ? null : Number(row.duration_seconds),
    };
}
