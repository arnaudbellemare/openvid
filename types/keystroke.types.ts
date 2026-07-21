export interface KeystrokeEvent {
    time: number;
    keys: string[];
}

export type KeystrokePosition = "top" | "bottom";

export interface KeystrokeConfig {
    enabled: boolean;
    position: KeystrokePosition;
    size: number;
    linger: number;
    backgroundOpacity: number;
}

export const DEFAULT_KEYSTROKE_CONFIG: KeystrokeConfig = {
    enabled: true,
    position: "bottom",
    size: 100,
    linger: 1.4,
    backgroundOpacity: 82,
};
