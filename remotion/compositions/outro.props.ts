// Pure prop definitions — no React and no `remotion` imports, so the render API
// route can read composition metadata without pulling in Remotion's React runtime.

export type OutroProps = {
    headline: string;
    cta: string;
    accent: string;
    background: string;
    foreground: string;
};

export const OUTRO_DEFAULTS: OutroProps = {
    headline: "Thanks for watching",
    cta: "voicecommander.org",
    accent: "#2563eb",
    background: "#0b1120",
    foreground: "#f8fafc",
};
