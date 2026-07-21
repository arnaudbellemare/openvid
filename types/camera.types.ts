export type CameraShape = "squircle" | "circle"  | "square";
export type CameraAspectRatio = "square" | "portrait" | "landscape";

export type CameraCorner =
    | "top-left"
    | "top-right"
    | "bottom-left"
    | "bottom-right"
    | "custom";

export interface CameraPosition {
    x: number;
    y: number;
}

export interface CameraConfig {
    enabled: boolean;
    deviceId: string | null;
    shape: CameraShape;
    size: number;
    position: CameraPosition;
    corner: CameraCorner;
    mirror: boolean;
    aspectRatio?: CameraAspectRatio;
}

export interface MicrophoneConfig {
    enabled: boolean;
    deviceId: string | null;
    volume: number;
    noiseSuppression: boolean;
    echoCancellation: boolean;
}

export interface RecordingSetupConfig {
    backend?: "browser" | "native";
    nativeCapture?: import("./native-capture.types").NativeCaptureOptions;
    camera: CameraConfig;
    microphone: MicrophoneConfig;
    systemAudio: boolean;
}

export interface MediaDeviceOption {
    deviceId: string;
    label: string;
    groupId: string;
}

export interface AvailableDevices {
    cameras: MediaDeviceOption[];
    microphones: MediaDeviceOption[];
}

export const DEFAULT_CAMERA_CONFIG: CameraConfig = {
    enabled: false,
    deviceId: null,
    shape: "squircle",
    size: 0.18,
    position: { x: 0.88, y: 0.88 },
    corner: "bottom-right",
    mirror: true,
    aspectRatio: "square",
};

export const DEFAULT_MICROPHONE_CONFIG: MicrophoneConfig = {
    enabled: false,
    deviceId: null,
    volume: 1,
    noiseSuppression: true,
    echoCancellation: true,
};

export const DEFAULT_RECORDING_SETUP: RecordingSetupConfig = {
    camera: DEFAULT_CAMERA_CONFIG,
    microphone: DEFAULT_MICROPHONE_CONFIG,
    systemAudio: false,
};

export const CORNER_POSITIONS: Record<
    Exclude<CameraCorner, "custom">,
    CameraPosition
> = {
    "top-left": { x: 0.12, y: 0.12 },
    "top-right": { x: 0.88, y: 0.12 },
    "bottom-left": { x: 0.12, y: 0.88 },
    "bottom-right": { x: 0.88, y: 0.88 },
};

export function getCameraLayout(
    config: CameraConfig,
    containerWidth: number,
    containerHeight: number
): { width: number; height: number; left: number; top: number } {
    const shortSide = Math.min(containerWidth, containerHeight);
    const baseSize = Math.min(
        config.size * shortSide,
        containerWidth,
        containerHeight
    );
    const aspect = getCameraAspectRatio(config);
    let width = aspect >= 1 ? baseSize * aspect : baseSize;
    let height = aspect >= 1 ? baseSize : baseSize / aspect;
    const fitScale = Math.min(1, containerWidth / width, containerHeight / height);
    width *= fitScale;
    height *= fitScale;
    const centerX = config.position.x * containerWidth;
    const centerY = config.position.y * containerHeight;
    const left = Math.max(0, Math.min(containerWidth - width, centerX - width / 2));
    const top = Math.max(0, Math.min(containerHeight - height, centerY - height / 2));
    return { width, height, left, top };
}

export function getCameraAspectRatio(config: CameraConfig): number {
    if (config.shape === "circle") return 1;
    if (config.aspectRatio === "portrait") return 3 / 4;
    if (config.aspectRatio === "landscape") return 16 / 9;
    return 1;
}

export const CAMERA_ASPECT_RATIOS: Array<{ id: CameraAspectRatio; icon: string }> = [
    { id: "square", icon: "solar:crop-minimalistic-bold" },
    { id: "portrait", icon: "solar:smartphone-2-bold" },
    { id: "landscape", icon: "solar:monitor-bold" },
];

export const CAMERA_SHAPES: Array<{ id: CameraShape; label: string; icon: string }> = [
    { id: "squircle", label: "Squircle", icon: "boxicons:squircle-filled" },
    { id: "circle", label: "Circle", icon: "material-symbols:circle" },
    { id: "square", label: "Square", icon: "material-symbols:square-rounded" },
];

export const RECORDING_SETUP_STORAGE_KEY = "openvid:recordingSetup";

export const VALID_CAMERA_SHAPES: CameraShape[] = ["squircle", "circle", "square"];

export const VALID_CAMERA_CORNERS: CameraCorner[] = ["top-left", "top-right", "bottom-left", "bottom-right", "custom"];

export const CORNER_BUTTONS: Array<{ id: Exclude<CameraCorner, "custom">; label: string; icon: string }> = [
    { id: "top-left", label: "Top left", icon: "solar:arrow-up-bold" },
    { id: "top-right", label: "Top right", icon: "solar:arrow-up-bold" },
    { id: "bottom-left", label: "Bottom left", icon: "solar:arrow-down-bold" },
    { id: "bottom-right", label: "Bottom right", icon: "solar:arrow-down-bold" },
];

export async function enumerateMediaDevices(): Promise<AvailableDevices> {
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.enumerateDevices) {
        return { cameras: [], microphones: [] };
    }

    try {
        const devices = await navigator.mediaDevices.enumerateDevices();
        return {
            cameras: devices
                .filter((d) => d.kind === "videoinput")
                .map((d) => ({
                    deviceId: d.deviceId,
                    label: d.label || "Camera",
                    groupId: d.groupId,
                })),
            microphones: devices
                .filter((d) => d.kind === "audioinput")
                .map((d) => ({
                    deviceId: d.deviceId,
                    label: d.label || "Microphone",
                    groupId: d.groupId,
                })),
        };
    } catch (err) {
        console.warn("Could not enumerate media devices:", err);
        return { cameras: [], microphones: [] };
    }
}

export async function requestCameraStream(
    deviceId: string | null
): Promise<MediaStream> {
    return requestMediaStreamWithTimeout({
        video: {
            deviceId: deviceId ? { exact: deviceId } : undefined,
            width: { ideal: 1280 },
            height: { ideal: 720 },
            frameRate: { ideal: 30 },
        },
        audio: false,
    }, "Camera permission timed out. Check the browser permission prompt and try again.");
}

export async function requestMicrophoneStream(
    deviceId: string | null,
    options: { noiseSuppression: boolean; echoCancellation: boolean }
): Promise<MediaStream> {
    return requestMediaStreamWithTimeout({
        video: false,
        audio: {
            deviceId: deviceId ? { exact: deviceId } : undefined,
            noiseSuppression: options.noiseSuppression,
            echoCancellation: options.echoCancellation,
        },
    }, "Microphone permission timed out. Check the browser permission prompt and try again.");
}

const MEDIA_PERMISSION_TIMEOUT_MS = 20_000;

function requestMediaStreamWithTimeout(
    constraints: MediaStreamConstraints,
    timeoutMessage: string
): Promise<MediaStream> {
    return new Promise((resolve, reject) => {
        let settled = false;
        const timer = setTimeout(() => {
            settled = true;
            reject(new DOMException(timeoutMessage, "TimeoutError"));
        }, MEDIA_PERMISSION_TIMEOUT_MS);
        navigator.mediaDevices.getUserMedia(constraints).then(
            (stream) => {
                if (settled) {
                    stream.getTracks().forEach((track) => track.stop());
                    return;
                }
                settled = true;
                clearTimeout(timer);
                resolve(stream);
            },
            (cause) => {
                if (settled) return;
                settled = true;
                clearTimeout(timer);
                reject(cause);
            }
        );
    });
}
