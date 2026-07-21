import { useCallback, useState } from "react";
import { saveUploadedVideo, getUploadedVideo, deleteUploadedVideo } from "@/lib/video-upload-cache";
import type { AspectRatio, CameraConfig, CursorSample, KeystrokeEvent, RecordingInteraction } from "@/types";

interface UploadedVideoData {
    url: string;
    videoId: string;
    duration: number;
    aspectRatio: AspectRatio;
    fileName: string;
    width: number;
    height: number;
    timestamp: number;
    interactions: RecordingInteraction[];
    cursorSamples: CursorSample[];
    keystrokes: KeystrokeEvent[];
    cameraBlob: Blob | null;
    cameraUrl: string | null;
    cameraConfig: CameraConfig | null;
}

interface UseVideoUploadReturn {
    uploadVideo: (file: File, interactions?: RecordingInteraction[], cursorSamples?: CursorSample[], keystrokes?: KeystrokeEvent[]) => Promise<UploadedVideoData | null>;
    loadUploadedVideo: () => Promise<UploadedVideoData | null>;
    clearUploadedVideo: () => Promise<void>;
    isUploading: boolean;
    uploadError: string | null;
}

const MAX_VIDEO_SIZE = 4 * 1024 * 1024 * 1024;
const ALLOWED_VIDEO_TYPES = ["video/mp4", "video/webm", "video/quicktime", "video/x-matroska"];

function mapAspectRatio(ratio: string): AspectRatio {
    switch (ratio.replace("/", ":")) {
        case "16:9": return "16:9";
        case "9:16": return "9:16";
        case "1:1": return "1:1";
        case "4:3": return "4:3";
        case "3:4": return "3:4";
        default: return "auto";
    }
}

export function useVideoUpload(): UseVideoUploadReturn {
    const [isUploading, setIsUploading] = useState(false);
    const [uploadError, setUploadError] = useState<string | null>(null);

    const uploadVideo = useCallback(async (
        file: File,
        interactions: RecordingInteraction[] = [],
        cursorSamples: CursorSample[] = [],
        keystrokes: KeystrokeEvent[] = []
    ): Promise<UploadedVideoData | null> => {
        setIsUploading(true);
        setUploadError(null);

        try {
            if (!ALLOWED_VIDEO_TYPES.includes(file.type)) {
                throw new Error("Unsupported video format. Use MP4, WebM, MOV, or MKV.");
            }

            if (file.size > MAX_VIDEO_SIZE) {
                throw new Error("This video is too large. The maximum size is 4 GB.");
            }

            if (navigator.storage?.estimate) {
                const estimate = await navigator.storage.estimate();
                const available = (estimate.quota ?? 0) - (estimate.usage ?? 0);
                if (estimate.quota && available < file.size * 1.2) {
                    throw new Error("There is not enough local storage to import this video.");
                }
            }

            const cachedVideo = await saveUploadedVideo(file, interactions, cursorSamples, keystrokes);

            const url = URL.createObjectURL(cachedVideo.blob);
            const videoId = `uploaded-${cachedVideo.uploadedAt}`;

            return {
                url,
                videoId,
                duration: cachedVideo.duration,
                aspectRatio: mapAspectRatio(cachedVideo.aspectRatio),
                fileName: cachedVideo.fileName,
                width: cachedVideo.width,
                height: cachedVideo.height,
                timestamp: cachedVideo.uploadedAt,
                interactions: cachedVideo.interactions ?? [],
                cursorSamples: cachedVideo.cursorSamples ?? [],
                keystrokes: cachedVideo.keystrokes ?? [],
                cameraBlob: cachedVideo.cameraBlob ?? null,
                cameraUrl: cachedVideo.cameraBlob ? URL.createObjectURL(cachedVideo.cameraBlob) : null,
                cameraConfig: cachedVideo.cameraConfig ?? null,
            };
        } catch (error) {
            const errorMessage = error instanceof Error ? error.message : "The video could not be uploaded.";
            setUploadError(errorMessage);
            console.error("Video upload error:", error);
            return null;
        } finally {
            setIsUploading(false);
        }
    }, []);

    const loadUploadedVideo = useCallback(async (): Promise<UploadedVideoData | null> => {
        try {
            const cachedVideo = await getUploadedVideo();
            
            if (!cachedVideo) {
                return null;
            }

            const url = URL.createObjectURL(cachedVideo.blob);
            const videoId = `uploaded-${cachedVideo.uploadedAt}`;

            return {
                url,
                videoId,
                duration: cachedVideo.duration,
                aspectRatio: mapAspectRatio(cachedVideo.aspectRatio),
                fileName: cachedVideo.fileName,
                width: cachedVideo.width,
                height: cachedVideo.height,
                timestamp: cachedVideo.uploadedAt,
                interactions: cachedVideo.interactions ?? [],
                cursorSamples: cachedVideo.cursorSamples ?? [],
                keystrokes: cachedVideo.keystrokes ?? [],
                cameraBlob: cachedVideo.cameraBlob ?? null,
                cameraUrl: cachedVideo.cameraBlob ? URL.createObjectURL(cachedVideo.cameraBlob) : null,
                cameraConfig: cachedVideo.cameraConfig ?? null,
            };
        } catch (error) {
            console.error("Error loading uploaded video:", error);
            return null;
        }
    }, []);

    const clearUploadedVideo = useCallback(async (): Promise<void> => {
        try {
            await deleteUploadedVideo();
        } catch (error) {
            console.error("Error clearing uploaded video:", error);
        }
    }, []);

    return {
        uploadVideo,
        loadUploadedVideo,
        clearUploadedVideo,
        isUploading,
        uploadError,
    };
}
