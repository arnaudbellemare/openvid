export type CanvasElementType = "svg" | "image" | "text" | "videoOverlay";

export interface CanvasElementBase {
    id: string;
    type: CanvasElementType;
    x: number;
    y: number;
    width: number;
    height: number;
    rotation: number;
    opacity: number;
    zIndex: number;
    visible?: boolean;
    locked?: boolean;
    groupId?: string;
}

export interface SvgElement extends CanvasElementBase {
    type: "svg";
    category: string;
    svgId: string;
    color?: string;
}
    
export interface ImageElement extends CanvasElementBase {
    type: "image";
    category: string;
    imagePath: string;
}

export interface TextElement extends CanvasElementBase {
    type: "text";
    content: string;
    fontSize: number;
    fontFamily: string;
    fontWeight: "normal" | "medium" | "bold";
    color: string;
}

/**
 * A Remotion-rendered overlay (e.g. a lower third) held as an alpha WebM and
 * composited over the recording between `startTime` and `endTime` on the
 * timeline. Unlike the other element types this one is time-aware, so the
 * renderer needs the current frame time to draw it.
 */
export interface VideoOverlayElement extends CanvasElementBase {
    type: "videoOverlay";
    /** data: URL of the transparent WebM, so the element survives a reload. */
    src: string;
    /** Timeline seconds during which the overlay is visible. */
    startTime: number;
    endTime: number;
    /** Composition id it was rendered from, for labelling in the layers panel. */
    compositionId?: string;
}

export type CanvasElement = SvgElement | ImageElement | TextElement | VideoOverlayElement;

export interface SvgCategory {
    id: string;
    title: string;
    items: SvgItem[];
}

export interface SvgItem {
    id: string;
    name: string;
    icon?: string;
}

export interface ImageCategory {
    id: string;
    title: string;
    items: ImageItem[];
}

export interface ImageItem {
    id: string;
    name: string;
    imagePath: string;
    previewPath?: string;
}

export interface ElementsMenuProps {
    onAddElement: (element: CanvasElement) => void;
    selectedElement?: CanvasElement | null;
    onUpdateElement?: (id: string, updates: Partial<CanvasElement>) => void;
    onDeleteElement?: (id: string) => void;
    onBringToFront?: (id: string) => void;
    onSendToBack?: (id: string) => void;
}

export const PRESET_COLORS = ["#FFFFFF", "#000000", "#FF0000", "#00FF00", "#0000FF"];

export const TEXT_PRESETS = [
    { label: "Title", fontSize: 48, weight: "bold", sample: "Title" },
    { label: "Subtitle", fontSize: 32, weight: "medium", sample: "Subtitle" },
    { label: "Body", fontSize: 24, weight: "normal", sample: "Body text" },
    { label: "Caption", fontSize: 18, weight: "normal", sample: "Caption" },
] as const;

export const FONT_FAMILIES = ["Inter", "Roboto", "Arial", "Georgia", "Courier New", "Comic Sans MS"];

export const FONT_WEIGHTS = [
    { key: "normal", label: "Regular" },
    { key: "medium", label: "Medium" },
    { key: "bold", label: "Bold" },
] as const;

export interface UploadedImage {
    id: string;
    name: string;
    dataUrl: string;
    uploadedAt: number;
}


export const MAX_FILE_SIZE = 5 * 1024 * 1024;
export const ACCEPTED_FORMATS = ["image/png", "image/jpeg", "image/jpg", "image/webp", "image/gif"];
