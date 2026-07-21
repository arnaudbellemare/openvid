// Pure prop definitions — no React and no `remotion` imports, so the render API
// route can read composition metadata without pulling in Remotion's React runtime.

export type ChapterProps = {
    index: string;
    title: string;
    accent: string;
    background: string;
    foreground: string;
};

export const CHAPTER_DEFAULTS: ChapterProps = {
    index: "01",
    title: "Command Center",
    accent: "#2563eb",
    background: "#0b1120",
    foreground: "#f8fafc",
};
