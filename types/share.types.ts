export type ShareExpirationDays = 1 | 7 | 30 | null;

export interface RecordingShare {
    id: string;
    title: string;
    createdAt: string;
    expiresAt: string | null;
    revokedAt: string | null;
    allowDownloads: boolean;
    fileSize: number;
    durationSeconds: number | null;
}

export interface PublishShareOptions {
    title: string;
    expirationDays: ShareExpirationDays;
    allowDownloads: boolean;
}

export interface PublishShareProgress {
    phase: "rendering" | "uploading" | "publishing" | "complete";
    progress: number;
}
