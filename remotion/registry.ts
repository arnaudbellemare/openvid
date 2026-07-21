// Import only from pure prop modules. This file is read by the server render
// route, which must never pull in React or the `remotion` runtime.
import { TITLE_CARD_DEFAULTS, type TitleCardProps } from "./compositions/title-card.props";
import { OUTRO_DEFAULTS, type OutroProps } from "./compositions/outro.props";
import { CHAPTER_DEFAULTS, type ChapterProps } from "./compositions/chapter.props";
import { LOWER_THIRD_DEFAULTS, type LowerThirdProps } from "./compositions/lower-third.props";

export const REMOTION_FPS = 30;

// Describes an editable prop so the Titles menu can build its form from the
// registry instead of hardcoding inputs per composition.
export interface RemotionField {
    key: string;
    label: string;
    type: "text" | "color";
    maxLength?: number;
}

const COLOR_FIELDS: RemotionField[] = [
    { key: "accent", label: "Accent", type: "color" },
    { key: "background", label: "Background", type: "color" },
];

// Single source of truth for the Remotion compositions Recorder can place on the
// timeline. Both the Player preview and the server renderer read from here, so a
// composition can never drift between preview and export.
export const REMOTION_COMPOSITIONS = {
    "title-card": {
        id: "title-card",
        label: "Title card",
        kind: "clip",
        defaultProps: TITLE_CARD_DEFAULTS,
        defaultDurationInFrames: 90,
        fields: [
            { key: "title", label: "Title", type: "text", maxLength: 80 },
            { key: "subtitle", label: "Subtitle", type: "text", maxLength: 120 },
            ...COLOR_FIELDS,
        ] as RemotionField[],
    },
    chapter: {
        id: "chapter",
        label: "Chapter",
        kind: "clip",
        defaultProps: CHAPTER_DEFAULTS,
        defaultDurationInFrames: 60,
        fields: [
            { key: "index", label: "Number", type: "text", maxLength: 4 },
            { key: "title", label: "Title", type: "text", maxLength: 80 },
            ...COLOR_FIELDS,
        ] as RemotionField[],
    },
    outro: {
        id: "outro",
        label: "Outro",
        kind: "clip",
        defaultProps: OUTRO_DEFAULTS,
        defaultDurationInFrames: 90,
        fields: [
            { key: "headline", label: "Headline", type: "text", maxLength: 80 },
            { key: "cta", label: "Call to action", type: "text", maxLength: 80 },
            ...COLOR_FIELDS,
        ] as RemotionField[],
    },
    "lower-third": {
        id: "lower-third",
        label: "Lower third",
        // Rendered as a transparent still and composited as a canvas overlay
        // rather than appended to the video track.
        kind: "overlay",
        defaultProps: LOWER_THIRD_DEFAULTS,
        defaultDurationInFrames: 60,
        fields: [
            { key: "name", label: "Name", type: "text", maxLength: 60 },
            { key: "role", label: "Role", type: "text", maxLength: 80 },
            ...COLOR_FIELDS,
        ] as RemotionField[],
    },
} as const;

export type RemotionCompositionId = keyof typeof REMOTION_COMPOSITIONS;

export const REMOTION_COMPOSITION_LIST = Object.values(REMOTION_COMPOSITIONS);

export function isRemotionCompositionId(value: unknown): value is RemotionCompositionId {
    return typeof value === "string" && Object.hasOwn(REMOTION_COMPOSITIONS, value);
}

export function remotionDefaults(id: RemotionCompositionId) {
    return REMOTION_COMPOSITIONS[id];
}

export type { TitleCardProps, OutroProps, ChapterProps, LowerThirdProps };
