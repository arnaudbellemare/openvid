// Pure prop definitions — no React and no `remotion` imports, so the render API
// route can read composition metadata without pulling in Remotion's React runtime.

// A type alias (not an interface) so it carries an implicit index signature and
// satisfies Remotion's `Record<string, unknown>` props constraint.
export type TitleCardProps = {
    title: string;
    subtitle: string;
    accent: string;
    background: string;
    foreground: string;
};

export const TITLE_CARD_DEFAULTS: TitleCardProps = {
    title: "Voice Commander",
    subtitle: "Local voice control for macOS",
    accent: "#2563eb",
    background: "#0b1120",
    foreground: "#f8fafc",
};
