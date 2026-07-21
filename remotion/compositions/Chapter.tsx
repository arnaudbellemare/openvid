import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { CHAPTER_DEFAULTS, type ChapterProps } from "./chapter.props";

export { CHAPTER_DEFAULTS };
export type { ChapterProps };

// Section divider: an oversized index number with the chapter title wiping in
// beside it. Left-aligned so it reads as a beat marker rather than a title card.
export const Chapter: React.FC<ChapterProps> = ({ index, title, accent, background, foreground }) => {
    const frame = useCurrentFrame();
    const { fps, durationInFrames, width } = useVideoConfig();

    const enter = spring({ frame, fps, config: { damping: 200 }, durationInFrames: Math.round(fps * 0.8) });
    const titleEnter = spring({
        frame: frame - Math.round(fps * 0.15),
        fps,
        config: { damping: 200 },
        durationInFrames: Math.round(fps * 0.8),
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
                    alignItems: "flex-start",
                    padding: "0 10%",
                    fontFamily:
                        'ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
                }}
            >
                <div style={{ display: "flex", alignItems: "baseline", gap: width * 0.03 }}>
                    <span
                        style={{
                            color: accent,
                            fontSize: width * 0.11,
                            fontWeight: 800,
                            lineHeight: 1,
                            letterSpacing: "-0.05em",
                            opacity: enter,
                            transform: `translateY(${interpolate(enter, [0, 1], [40, 0])}px)`,
                        }}
                    >
                        {index}
                    </span>
                    <span
                        style={{
                            color: foreground,
                            fontSize: width * 0.05,
                            fontWeight: 700,
                            letterSpacing: "-0.03em",
                            // Wipe the title in from the left rather than fading it.
                            clipPath: `inset(0 ${interpolate(titleEnter, [0, 1], [100, 0])}% 0 0)`,
                            opacity: titleEnter > 0 ? 1 : 0,
                        }}
                    >
                        {title}
                    </span>
                </div>
                <div
                    style={{
                        height: 4,
                        width: interpolate(titleEnter, [0, 1], [0, width * 0.5]),
                        backgroundColor: accent,
                        borderRadius: 999,
                        marginTop: width * 0.025,
                        opacity: 0.5,
                    }}
                />
            </AbsoluteFill>
        </AbsoluteFill>
    );
};
