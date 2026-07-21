import type { EditorState } from "./editor-state.types";

export const EDITOR_PRESET_SCHEMA_VERSION = 1 as const;

export const EDITOR_PRESET_SETTING_KEYS = [
    "backgroundTab", "selectedWallpaper", "backgroundBlur", "padding", "roundedCorners", "shadows",
    "selectedImageUrl", "backgroundColorConfig", "aspectRatio", "customDimensions", "mockupId", "mockupConfig",
    "muteOriginalAudio", "masterVolume", "audioEnhancement", "cameraConfig", "videoTransform", "imageTransform",
    "apply3DToBackground", "imageMaskConfig", "videoMaskConfig", "imagePhoneActive", "imagePhoneX", "imagePhoneY",
    "imagePhoneScale", "imagePhoneRotX", "imagePhoneRotY", "imagePhoneRotZ", "imagePhonePerspective", "imagePhoneDevice",
    "imagePhonePresetId", "imagePhoneOpening", "imagePhoneShadow", "imagePhoneShadowColor", "cursorConfig",
    "keystrokeConfig", "captionConfig",
] as const satisfies readonly (keyof EditorState)[];

export type EditorPresetSettings = Pick<EditorState, (typeof EDITOR_PRESET_SETTING_KEYS)[number]>;

export interface EditorPreset {
    schemaVersion: typeof EDITOR_PRESET_SCHEMA_VERSION;
    id: string;
    name: string;
    createdAt: string;
    settings: EditorPresetSettings;
}
