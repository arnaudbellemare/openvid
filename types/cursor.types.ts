export interface CursorSample {
    time: number;
    x: number;
    y: number;
    visible: boolean;
    pressed: boolean;
}

export interface CursorConfig {
    enabled: boolean;
    size: number;
    smoothing: number;
    clickEffect: boolean;
    hideWhenIdle: boolean;
    idleTimeout: number;
}

export interface CursorFrame {
    x: number;
    y: number;
    visible: boolean;
    pressed: boolean;
    clickAge: number | null;
}

export const DEFAULT_CURSOR_CONFIG: CursorConfig = {
    enabled: true,
    size: 100,
    smoothing: 72,
    clickEffect: true,
    hideWhenIdle: false,
    idleTimeout: 3,
};
