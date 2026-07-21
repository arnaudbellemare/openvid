import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { LOWER_THIRD_DEFAULTS, type LowerThirdProps } from "./lower-third.props";

export { LOWER_THIRD_DEFAULTS };
export type { LowerThirdProps };

// Unlike the full-frame cards, this composition draws NOTHING outside the name
// plate — the rest of the frame stays transparent so it can be rendered to a
// PNG with alpha and composited over the recording as a canvas overlay.
export const LowerThird: React.FC<LowerThirdProps> = ({ name, role, accent, background, foreground }) => {
    const frame = useCurrentFrame();
    const { fps, width, height } = useVideoConfig();

    const enter = spring({ frame, fps, config: { damping: 200 }, durationInFrames: Math.round(fps * 0.8) });

    return (
        // No background colour on the root: transparency is the point.
        <AbsoluteFill>
            <div
                style={{
                    position: "absolute",
                    left: width * 0.06,
                    bottom: height * 0.12,
                    display: "flex",
                    alignItems: "stretch",
                    opacity: enter,
                    transform: `translateX(${interpolate(enter, [0, 1], [-40, 0])}px)`,
                    fontFamily:
                        'ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
                }}
            >
                <div style={{ width: width * 0.005, backgroundColor: accent, borderRadius: 999 }} />
                <div
                    style={{
                        backgroundColor: background,
                        padding: `${height * 0.028}px ${width * 0.028}px`,
                        display: "flex",
                        flexDirection: "column",
                        gap: height * 0.012,
                    }}
                >
                    <span
                        style={{
                            color: foreground,
                            fontSize: width * 0.028,
                            fontWeight: 800,
                            letterSpacing: "-0.02em",
                            lineHeight: 1,
                        }}
                    >
                        {name}
                    </span>
                    <span
                        style={{
                            color: accent,
                            fontSize: width * 0.016,
                            fontWeight: 600,
                            letterSpacing: "-0.01em",
                            lineHeight: 1,
                        }}
                    >
                        {role}
                    </span>
                </div>
            </div>
        </AbsoluteFill>
    );
};
