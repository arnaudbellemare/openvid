export interface CaptionCue {
    id: string;
    startTime: number;
    endTime: number;
    text: string;
}

export type CaptionPosition = "top" | "center" | "bottom";
export type CaptionAnimation = "none" | "fade" | "pop";

export interface CaptionConfig {
    enabled: boolean;
    fontFamily: string;
    fontSize: number;
    fontWeight: 600 | 700 | 800;
    textColor: string;
    backgroundColor: string;
    backgroundOpacity: number;
    position: CaptionPosition;
    maxWidth: number;
    animation: CaptionAnimation;
}

export const DEFAULT_CAPTION_CONFIG: CaptionConfig = {
    enabled: true,
    fontFamily: "Inter, sans-serif",
    fontSize: 52,
    fontWeight: 700,
    textColor: "#ffffff",
    backgroundColor: "#08090c",
    backgroundOpacity: 0.78,
    position: "bottom",
    maxWidth: 82,
    animation: "pop",
};
