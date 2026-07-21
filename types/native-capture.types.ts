export type NativeCapturePhase =
  | "idle"
  | "starting"
  | "recording"
  | "paused"
  | "stopping"
  | "completed"
  | "error";

export interface NativeDisplaySource {
  type: "display";
  id: number;
  name: string;
  width: number;
  height: number;
}

export interface NativeWindowSource {
  type: "window";
  id: number;
  title: string;
  application: string;
  width: number;
  height: number;
}

export type NativeCaptureSource = NativeDisplaySource | NativeWindowSource;

export interface NativeCaptureOptions {
  source: NativeCaptureSource;
  fps: number;
  systemAudio: boolean;
  microphone: boolean;
  cursorTrack: boolean;
  showsClicks: boolean;
  keystrokes: boolean;
}

export interface NativeCaptureAvailability {
  available: boolean;
  reason?: string;
  activeSession?: NativeCaptureStatus | null;
}

export interface NativeCaptureStatus {
  sessionId: string | null;
  phase: NativeCapturePhase;
  startedAt: number | null;
  updatedAt: number;
  fileName?: string;
  error?: string;
  cursorTracking?: boolean;
  keystrokeTracking?: boolean;
  cursorEmbedded?: boolean;
}

export interface NativeCaptureSources {
  displays: NativeDisplaySource[];
  windows: NativeWindowSource[];
}
