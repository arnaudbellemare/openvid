import type { CameraConfig, RecordingSetupConfig } from "./camera.types";

export type RecordingState =
    | "idle"
    | "selecting"
    | "countdown"
    | "starting"
    | "recording"
    | "stopping"
    | "processing";

export interface RecordingResult {
    blob: Blob;
    url: string;
    duration: number;
}

export interface RecordingContextType {
    state: RecordingState;
    countdown: number;
    recordingTime: number;
    error: string | null;
    startCountdown: (config?: RecordingSetupConfig) => Promise<void>;
    stopRecording: () => void;
    pauseRecording: () => void;
    resumeRecording: () => void;
    cancelRecording: () => void;
    dismissError: () => void;
    isIdle: boolean;
    isSelecting: boolean;
    isCountdown: boolean;
    isRecording: boolean;
    isPaused: boolean;
    isStopping: boolean;
    isProcessing: boolean;

    cameraStream: MediaStream | null;
    cameraConfig: CameraConfig | null;
    updateCameraConfig: (partial: Partial<CameraConfig>) => void;
}
