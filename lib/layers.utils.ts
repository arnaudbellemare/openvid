import { CanvasElement, SvgElement, TextElement, VideoOverlayElement } from "@/types/canvas-elements.types";

export function buildLayerNames(elements: CanvasElement[]): Map<string, string> {
    const typeCounts = new Map<string, number>();
    for (const el of elements) {
        if (el.type !== "text") {
            const key = el.type === "image"
                ? "image"
                : el.type === "videoOverlay"
                    ? "overlay"
                    : (el as SvgElement).svgId || "shape";
            typeCounts.set(key, (typeCounts.get(key) ?? 0) + 1);
        }
    }
    const typeIndexes = new Map<string, number>();
    const names = new Map<string, string>();
    for (const el of elements) {
        if (el.type === "text") {
            names.set(el.id, (el as TextElement).content?.slice(0, 24) || "Text");
        } else if (el.type === "image") {
            const idx = (typeIndexes.get("image") ?? 0) + 1;
            typeIndexes.set("image", idx);
            names.set(el.id, `Image-${idx}`);
        } else if (el.type === "videoOverlay") {
            const idx = (typeIndexes.get("overlay") ?? 0) + 1;
            typeIndexes.set("overlay", idx);
            const composition = (el as VideoOverlayElement).compositionId || "overlay";
            // "lower-third" -> "Lower third"
            const base = composition.replace(/-/g, " ").replace(/^./, (c) => c.toUpperCase());
            names.set(el.id, (typeCounts.get("overlay") ?? 1) > 1 ? `${base}-${idx}` : base);
        } else {
            const svgKey = (el as SvgElement).svgId || "shape";
            const total = typeCounts.get(svgKey) ?? 1;
            const idx = (typeIndexes.get(svgKey) ?? 0) + 1;
            typeIndexes.set(svgKey, idx);
            const base = svgKey.charAt(0).toUpperCase() + svgKey.slice(1);
            names.set(el.id, total > 1 ? `${base}-${idx}` : base);
        }
    }
    return names;
}

export function buildGroupNumbers(elements: CanvasElement[]): Map<string, number> {
    const map = new Map<string, number>();
    let n = 0;
    for (const el of elements) {
        if (el.groupId && !map.has(el.groupId)) map.set(el.groupId, ++n);
    }
    return map;
}
