// Pure prop definitions — no React and no `remotion` imports, so the render API
// route can read composition metadata without pulling in Remotion's React runtime.

export type LowerThirdProps = {
    name: string;
    role: string;
    accent: string;
    background: string;
    foreground: string;
};

export const LOWER_THIRD_DEFAULTS: LowerThirdProps = {
    name: "Voice Commander",
    role: "On-device voice control",
    accent: "#2563eb",
    background: "#0b1120",
    foreground: "#f8fafc",
};
