import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { OUTRO_DEFAULTS, type OutroProps } from "./outro.props";

export { OUTRO_DEFAULTS };
export type { OutroProps };

// Closing card: headline settles in, then a call to action rises under an accent rule.
export const Outro: React.FC<OutroProps> = ({ headline, cta, accent, background, foreground }) => {
    const frame = useCurrentFrame();
    const { fps, durationInFrames, width } = useVideoConfig();

    const enter = spring({ frame, fps, config: { damping: 200 }, durationInFrames: Math.round(fps * 0.9) });
    const ctaEnter = spring({
        frame: frame - Math.round(fps * 0.25),
        fps,
        config: { damping: 200 },
        durationInFrames: Math.round(fps * 0.9),
    });

    const outStart = Math.max(0, durationInFrames - Math.round(fps * 0.5));
    const opacity = interpolate(frame, [outStart, durationInFrames], [1, 0], {
        extrapolateLeft: "clamp",
        extrapolateRight: "clamp",
    });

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
                <h1
                    style={{
                        margin: 0,
                        color: foreground,
                        fontSize: width * 0.055,
                        lineHeight: 1.05,
                        fontWeight: 800,
                        letterSpacing: "-0.03em",
                        opacity: enter,
                        transform: `scale(${interpolate(enter, [0, 1], [0.94, 1])})`,
                    }}
                >
                    {headline}
                </h1>
                <div
                    style={{
                        height: 4,
                        width: interpolate(ctaEnter, [0, 1], [0, width * 0.1]),
                        backgroundColor: accent,
                        borderRadius: 999,
                        margin: `${width * 0.022}px 0`,
                    }}
                />
                <p
                    style={{
                        margin: 0,
                        color: accent,
                        fontSize: width * 0.024,
                        fontWeight: 600,
                        letterSpacing: "-0.01em",
                        opacity: ctaEnter,
                        transform: `translateY(${interpolate(ctaEnter, [0, 1], [16, 0])}px)`,
                    }}
                >
                    {cta}
                </p>
            </AbsoluteFill>
        </AbsoluteFill>
    );
};
