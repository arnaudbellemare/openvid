import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { TITLE_CARD_DEFAULTS, type TitleCardProps } from "./title-card.props";

export { TITLE_CARD_DEFAULTS };
export type { TitleCardProps };

// A title card sized by the composition, so it renders identically in the
// Player preview and in the server render.
export const TitleCard: React.FC<TitleCardProps> = ({
    title,
    subtitle,
    accent,
    background,
    foreground,
}) => {
    const frame = useCurrentFrame();
    const { fps, durationInFrames, width } = useVideoConfig();

    const enter = spring({ frame, fps, config: { damping: 200 }, durationInFrames: Math.round(fps * 0.9) });
    const subtitleEnter = spring({
        frame: frame - Math.round(fps * 0.18),
        fps,
        config: { damping: 200 },
        durationInFrames: Math.round(fps * 0.9),
    });

    // Fade the whole card out over the final 0.5s so it cuts cleanly into the next clip.
    const outStart = Math.max(0, durationInFrames - Math.round(fps * 0.5));
    const opacity = interpolate(frame, [outStart, durationInFrames], [1, 0], {
        extrapolateLeft: "clamp",
        extrapolateRight: "clamp",
    });

    const ruleWidth = interpolate(enter, [0, 1], [0, width * 0.14]);

    return (
        <AbsoluteFill style={{ backgroundColor: background, opacity }}>
            <AbsoluteFill
                style={{
                    justifyContent: "center",
                    alignItems: "center",
                    padding: "0 8%",
                    textAlign: "center",
                    fontFamily:
                        'ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
                }}
            >
                <div
                    style={{
                        height: 6,
                        width: ruleWidth,
                        backgroundColor: accent,
                        borderRadius: 999,
                        marginBottom: "3.2%",
                    }}
                />
                <h1
                    style={{
                        margin: 0,
                        color: foreground,
                        fontSize: width * 0.062,
                        lineHeight: 1.05,
                        fontWeight: 800,
                        letterSpacing: "-0.03em",
                        transform: `translateY(${interpolate(enter, [0, 1], [28, 0])}px)`,
                        opacity: enter,
                    }}
                >
                    {title}
                </h1>
                <p
                    style={{
                        margin: `${width * 0.014}px 0 0`,
                        color: foreground,
                        opacity: subtitleEnter * 0.72,
                        fontSize: width * 0.023,
                        fontWeight: 500,
                        letterSpacing: "-0.01em",
                        transform: `translateY(${interpolate(subtitleEnter, [0, 1], [18, 0])}px)`,
                    }}
                >
                    {subtitle}
                </p>
            </AbsoluteFill>
        </AbsoluteFill>
    );
};
