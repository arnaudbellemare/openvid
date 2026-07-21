import { normalizeAudioEnhancementConfig } from "./audio-enhancement.ts";
import { createInitialEditorState, type EditorState } from "../types/editor-state.types.ts";
import {
    EDITOR_PRESET_SCHEMA_VERSION,
    EDITOR_PRESET_SETTING_KEYS,
    type EditorPreset,
    type EditorPresetSettings,
} from "../types/preset.types.ts";

const STORAGE_KEY = "recorder:editor-presets:v1";
const MAX_PRESETS = 24;
export const MAX_PRESET_FILE_SIZE = 256 * 1024;

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function clamp(value: unknown, fallback: number, min: number, max: number): number {
    return typeof value === "number" && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
}

function safeString(value: unknown, fallback: string, maxLength: number): string {
    return typeof value === "string" ? value.slice(0, maxLength) : fallback;
}

function safeBoolean(value: unknown, fallback: boolean): boolean {
    return typeof value === "boolean" ? value : fallback;
}

function safeEnum<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
    return typeof value === "string" && allowed.includes(value as T) ? value as T : fallback;
}

function safeObject<T extends object>(value: unknown, fallback: T): T {
    return isRecord(value) ? { ...fallback, ...value } as T : { ...fallback };
}

function safeJsonValue(value: unknown, depth = 0): unknown {
    if (depth > 8) return undefined;
    if (value === null || typeof value === "boolean") return value;
    if (typeof value === "number") return Number.isFinite(value) ? value : undefined;
    if (typeof value === "string") return value.slice(0, 4096);
    if (Array.isArray(value)) return value.slice(0, 128).map((item) => safeJsonValue(item, depth + 1));
    if (!isRecord(value)) return undefined;

    const result: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value).slice(0, 128)) {
        if (key === "__proto__" || key === "prototype" || key === "constructor") continue;
        const safe = safeJsonValue(item, depth + 1);
        if (safe !== undefined) result[key] = safe;
    }
    return result;
}

function clonePresetSettings(state: EditorState): EditorPresetSettings {
    const settings = {} as EditorPresetSettings;
    for (const key of EDITOR_PRESET_SETTING_KEYS) Object.assign(settings, { [key]: safeJsonValue(state[key]) });
    return settings;
}

function sanitizeSettings(value: unknown): EditorPresetSettings {
    if (!isRecord(value)) throw new Error("Preset settings are missing.");
    const defaults = createInitialEditorState();
    const settings = clonePresetSettings(defaults);

    for (const key of EDITOR_PRESET_SETTING_KEYS) {
        if (!(key in value)) continue;
        const safe = safeJsonValue(value[key]);
        if (safe !== undefined) Object.assign(settings, { [key]: safe });
    }

    settings.backgroundTab = ["wallpaper", "image", "color"].includes(String(settings.backgroundTab)) ? settings.backgroundTab : defaults.backgroundTab;
    settings.aspectRatio = ["auto", "16:9", "9:16", "1:1", "4:3", "3:4", "custom"].includes(String(settings.aspectRatio)) ? settings.aspectRatio : defaults.aspectRatio;
    settings.selectedWallpaper = Math.round(clamp(settings.selectedWallpaper, defaults.selectedWallpaper, -1, 1000));
    settings.backgroundBlur = clamp(settings.backgroundBlur, defaults.backgroundBlur, 0, 100);
    settings.padding = clamp(settings.padding, defaults.padding, 0, 100);
    settings.roundedCorners = clamp(settings.roundedCorners, defaults.roundedCorners, 0, 100);
    settings.shadows = clamp(settings.shadows, defaults.shadows, 0, 100);
    settings.masterVolume = clamp(settings.masterVolume, defaults.masterVolume, 0, 2);
    settings.selectedImageUrl = safeString(settings.selectedImageUrl, "", 4096);
    if (settings.selectedImageUrl.startsWith("blob:")) settings.selectedImageUrl = "";
    settings.mockupId = safeString(settings.mockupId, defaults.mockupId, 120);
    settings.imagePhonePresetId = safeString(settings.imagePhonePresetId, defaults.imagePhonePresetId, 120);
    settings.imagePhoneShadowColor = safeString(settings.imagePhoneShadowColor, defaults.imagePhoneShadowColor, 32);
    settings.muteOriginalAudio = safeBoolean(settings.muteOriginalAudio, defaults.muteOriginalAudio);
    settings.apply3DToBackground = safeBoolean(settings.apply3DToBackground, defaults.apply3DToBackground);
    settings.imagePhoneActive = safeBoolean(settings.imagePhoneActive, defaults.imagePhoneActive);

    const mockup = safeObject(settings.mockupConfig, defaults.mockupConfig);
    settings.mockupConfig = {
        darkMode: safeBoolean(mockup.darkMode, defaults.mockupConfig.darkMode),
        frameColor: safeString(mockup.frameColor, defaults.mockupConfig.frameColor, 32),
        url: safeString(mockup.url, defaults.mockupConfig.url, 2048),
        headerScale: clamp(mockup.headerScale, defaults.mockupConfig.headerScale, 25, 200),
        headerOpacity: clamp(mockup.headerOpacity, defaults.mockupConfig.headerOpacity, 0, 100),
        cornerRadius: clamp(mockup.cornerRadius, defaults.mockupConfig.cornerRadius, 0, 100),
    };

    const videoTransform = safeObject(settings.videoTransform, defaults.videoTransform);
    settings.videoTransform = {
        rotation: clamp(videoTransform.rotation, defaults.videoTransform.rotation, -360, 360),
        translateX: clamp(videoTransform.translateX, defaults.videoTransform.translateX, -10_000, 10_000),
        translateY: clamp(videoTransform.translateY, defaults.videoTransform.translateY, -10_000, 10_000),
    };

    const imageTransform = safeObject(settings.imageTransform, defaults.imageTransform);
    settings.imageTransform = {
        id: safeString(imageTransform.id, defaults.imageTransform.id, 120),
        label: safeString(imageTransform.label, defaults.imageTransform.label, 120),
        rotateX: clamp(imageTransform.rotateX, defaults.imageTransform.rotateX, -360, 360),
        rotateY: clamp(imageTransform.rotateY, defaults.imageTransform.rotateY, -360, 360),
        rotateZ: clamp(imageTransform.rotateZ, defaults.imageTransform.rotateZ, -360, 360),
        translateY: clamp(imageTransform.translateY, defaults.imageTransform.translateY, -10_000, 10_000),
        scale: clamp(imageTransform.scale, defaults.imageTransform.scale, 0.05, 10),
        perspective: clamp(imageTransform.perspective, defaults.imageTransform.perspective ?? 600, 100, 5000),
    };

    const sanitizeMask = (value: unknown, fallback: typeof defaults.imageMaskConfig) => {
        const mask = safeObject(value, fallback);
        return {
            enabled: safeBoolean(mask.enabled, fallback.enabled),
            ...(typeof mask.angle === "number" ? { angle: clamp(mask.angle, 0, -360, 360) } : {}),
            ...(typeof mask.angleFrom === "number" ? { angleFrom: clamp(mask.angleFrom, 0, -360, 360) } : {}),
            ...(typeof mask.angleTo === "number" ? { angleTo: clamp(mask.angleTo, 0, -360, 360) } : {}),
        };
    };
    settings.imageMaskConfig = sanitizeMask(settings.imageMaskConfig, defaults.imageMaskConfig);
    settings.videoMaskConfig = sanitizeMask(settings.videoMaskConfig, defaults.videoMaskConfig);

    const cursor = safeObject(settings.cursorConfig, defaults.cursorConfig);
    settings.cursorConfig = {
        enabled: safeBoolean(cursor.enabled, defaults.cursorConfig.enabled),
        size: clamp(cursor.size, defaults.cursorConfig.size, 25, 300),
        smoothing: clamp(cursor.smoothing, defaults.cursorConfig.smoothing, 0, 100),
        clickEffect: safeBoolean(cursor.clickEffect, defaults.cursorConfig.clickEffect),
        hideWhenIdle: safeBoolean(cursor.hideWhenIdle, defaults.cursorConfig.hideWhenIdle),
        idleTimeout: clamp(cursor.idleTimeout, defaults.cursorConfig.idleTimeout, 0.25, 30),
    };

    const keystroke = safeObject(settings.keystrokeConfig, defaults.keystrokeConfig);
    settings.keystrokeConfig = {
        enabled: safeBoolean(keystroke.enabled, defaults.keystrokeConfig.enabled),
        position: safeEnum(keystroke.position, ["top", "bottom"] as const, defaults.keystrokeConfig.position),
        size: clamp(keystroke.size, defaults.keystrokeConfig.size, 25, 300),
        linger: clamp(keystroke.linger, defaults.keystrokeConfig.linger, 0.1, 10),
        backgroundOpacity: clamp(keystroke.backgroundOpacity, defaults.keystrokeConfig.backgroundOpacity, 0, 100),
    };

    const caption = safeObject(settings.captionConfig, defaults.captionConfig);
    settings.captionConfig = {
        enabled: safeBoolean(caption.enabled, defaults.captionConfig.enabled),
        fontFamily: safeString(caption.fontFamily, defaults.captionConfig.fontFamily, 200),
        fontSize: clamp(caption.fontSize, defaults.captionConfig.fontSize, 12, 200),
        fontWeight: [600, 700, 800].includes(Number(caption.fontWeight)) ? Number(caption.fontWeight) as 600 | 700 | 800 : defaults.captionConfig.fontWeight,
        textColor: safeString(caption.textColor, defaults.captionConfig.textColor, 32),
        backgroundColor: safeString(caption.backgroundColor, defaults.captionConfig.backgroundColor, 32),
        backgroundOpacity: clamp(caption.backgroundOpacity, defaults.captionConfig.backgroundOpacity, 0, 1),
        position: safeEnum(caption.position, ["top", "center", "bottom"] as const, defaults.captionConfig.position),
        maxWidth: clamp(caption.maxWidth, defaults.captionConfig.maxWidth, 20, 100),
        animation: safeEnum(caption.animation, ["none", "fade", "pop"] as const, defaults.captionConfig.animation),
    };

    settings.customDimensions = isRecord(settings.customDimensions) ? {
        width: Math.round(clamp(settings.customDimensions.width, 1920, 16, 8192)),
        height: Math.round(clamp(settings.customDimensions.height, 1080, 16, 8192)),
    } : null;
    settings.cameraConfig = isRecord(settings.cameraConfig) ? {
        enabled: safeBoolean(settings.cameraConfig.enabled, false),
        deviceId: typeof settings.cameraConfig.deviceId === "string" ? settings.cameraConfig.deviceId.slice(0, 512) : null,
        shape: safeEnum(settings.cameraConfig.shape, ["squircle", "circle", "square"] as const, "squircle"),
        size: clamp(settings.cameraConfig.size, 0.18, 0.05, 1),
        position: isRecord(settings.cameraConfig.position) ? {
            x: clamp(settings.cameraConfig.position.x, 0.88, 0, 1),
            y: clamp(settings.cameraConfig.position.y, 0.88, 0, 1),
        } : { x: 0.88, y: 0.88 },
        corner: safeEnum(settings.cameraConfig.corner, ["top-left", "top-right", "bottom-left", "bottom-right", "custom"] as const, "bottom-right"),
        mirror: safeBoolean(settings.cameraConfig.mirror, true),
        aspectRatio: safeEnum(settings.cameraConfig.aspectRatio, ["square", "portrait", "landscape"] as const, "square"),
    } : null;

    settings.imagePhoneX = clamp(settings.imagePhoneX, defaults.imagePhoneX, -10_000, 10_000);
    settings.imagePhoneY = clamp(settings.imagePhoneY, defaults.imagePhoneY, -10_000, 10_000);
    settings.imagePhoneScale = clamp(settings.imagePhoneScale, defaults.imagePhoneScale, 0.05, 10);
    settings.imagePhoneRotX = clamp(settings.imagePhoneRotX, defaults.imagePhoneRotX, -360, 360);
    settings.imagePhoneRotY = clamp(settings.imagePhoneRotY, defaults.imagePhoneRotY, -360, 360);
    settings.imagePhoneRotZ = clamp(settings.imagePhoneRotZ, defaults.imagePhoneRotZ, -360, 360);
    settings.imagePhonePerspective = clamp(settings.imagePhonePerspective, defaults.imagePhonePerspective, 100, 5000);
    settings.imagePhoneOpening = clamp(settings.imagePhoneOpening, defaults.imagePhoneOpening, 0, 1);
    settings.imagePhoneShadow = clamp(settings.imagePhoneShadow, defaults.imagePhoneShadow, 0, 1);
    settings.imagePhoneDevice = safeEnum(settings.imagePhoneDevice, ["phone", "iphone", "iphone-13-pro-max", "iphone-17-pro-max", "double_iphone_13_pro", "samsung", "laptop", "ipad_mini_6_2021"] as const, defaults.imagePhoneDevice);
    settings.audioEnhancement = normalizeAudioEnhancementConfig(settings.audioEnhancement);
    return settings;
}

function createPresetId(): string {
    if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
    return `preset-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function createEditorPreset(name: string, state: EditorState, now = new Date()): EditorPreset {
    const normalizedName = name.trim().replace(/\s+/g, " ").slice(0, 80);
    if (!normalizedName) throw new Error("Preset name is required.");
    return {
        schemaVersion: EDITOR_PRESET_SCHEMA_VERSION,
        id: createPresetId(),
        name: normalizedName,
        createdAt: now.toISOString(),
        settings: clonePresetSettings(state),
    };
}

export function parseEditorPreset(value: unknown): EditorPreset {
    const raw = typeof value === "string" ? JSON.parse(value) as unknown : value;
    if (!isRecord(raw)) throw new Error("Preset file is not a JSON object.");
    if (raw.schemaVersion !== EDITOR_PRESET_SCHEMA_VERSION) throw new Error("This preset version is not supported.");
    const name = safeString(raw.name, "", 80).trim();
    if (!name) throw new Error("Preset name is missing.");
    const createdAt = safeString(raw.createdAt, "", 64);
    if (!Number.isFinite(Date.parse(createdAt))) throw new Error("Preset date is invalid.");
    return {
        schemaVersion: EDITOR_PRESET_SCHEMA_VERSION,
        id: safeString(raw.id, createPresetId(), 120),
        name,
        createdAt,
        settings: sanitizeSettings(raw.settings),
    };
}

export function serializeEditorPreset(preset: EditorPreset): string {
    return JSON.stringify(parseEditorPreset(preset), null, 2);
}

export function applyEditorPreset(current: EditorState, preset: EditorPreset): EditorState {
    return { ...current, ...parseEditorPreset(preset).settings };
}

export function loadEditorPresets(): EditorPreset[] {
    if (typeof localStorage === "undefined") return [];
    try {
        const value = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]") as unknown;
        if (!Array.isArray(value)) return [];
        return value.slice(0, MAX_PRESETS).flatMap((item) => {
            try { return [parseEditorPreset(item)]; } catch { return []; }
        });
    } catch { return []; }
}

export function storeEditorPreset(preset: EditorPreset): EditorPreset[] {
    const validated = parseEditorPreset(preset);
    const next = [validated, ...loadEditorPresets().filter((item) => item.id !== validated.id)].slice(0, MAX_PRESETS);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    return next;
}

export function removeEditorPreset(id: string): EditorPreset[] {
    const next = loadEditorPresets().filter((preset) => preset.id !== id);
    if (typeof localStorage !== "undefined") localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    return next;
}
