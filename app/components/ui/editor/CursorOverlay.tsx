import type { CursorConfig, CursorFrame } from "@/types/cursor.types";

interface CursorOverlayProps {
    frame: CursorFrame | null;
    config: CursorConfig;
}

export function CursorOverlay({ frame, config }: CursorOverlayProps) {
    if (!frame?.visible || !config.enabled) return null;
    const pulseProgress = frame.clickAge === null ? null : Math.min(1, frame.clickAge / 0.42);

    return (
        <div
            data-testid="cursor-overlay"
            className="absolute pointer-events-none z-40"
            style={{
                left: `${frame.x * 100}%`, top: `${frame.y * 100}%`,
                width: `${3.8 * config.size / 100}%`, minWidth: 14,
                transform: frame.pressed ? "scale(0.88)" : "scale(1)",
                transformOrigin: "0 0", transition: "transform 80ms ease-out",
                filter: "drop-shadow(0 2px 2px rgba(0,0,0,.5))",
            }}
            aria-hidden="true"
        >
            {pulseProgress !== null && (
                <span
                    className="absolute rounded-full border-2 border-[#00A3FF]"
                    style={{
                        left: 0, top: 0, width: `${50 + pulseProgress * 180}%`,
                        aspectRatio: "1", opacity: 1 - pulseProgress,
                        transform: "translate(-50%, -50%)",
                    }}
                />
            )}
            <svg viewBox="0 0 22 32" className="block w-full h-auto overflow-visible">
                <path d="M1 1v25l6.4-5.7 5.2 10.5 5-2.5-5.2-10H21L1 1Z" fill="white" stroke="rgba(10,10,12,.96)" strokeWidth="2" strokeLinejoin="round" />
            </svg>
        </div>
    );
}
