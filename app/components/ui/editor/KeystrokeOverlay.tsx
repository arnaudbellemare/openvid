import type { KeystrokeConfig } from "@/types/keystroke.types";
import type { VisibleKeystroke } from "@/lib/keystroke-track";

interface KeystrokeOverlayProps {
    events: VisibleKeystroke[];
    config: KeystrokeConfig;
}

export function KeystrokeOverlay({ events, config }: KeystrokeOverlayProps) {
    if (!config.enabled || events.length === 0) return null;
    return (
        <div
            data-testid="keystroke-overlay"
            className="absolute inset-x-0 pointer-events-none z-500 flex flex-col items-center gap-[0.7cqh]"
            style={{
                ...(config.position === "top" ? { top: "6.5%" } : { bottom: "6.5%" }),
                fontSize: `${2.6 * config.size / 100}cqh`,
            }}
            aria-hidden="true"
        >
            {events.map((event, eventIndex) => (
                <div key={`${event.time}-${eventIndex}`} className="flex items-center gap-[0.45em]" style={{ opacity: event.opacity }}>
                    {event.keys.map((key, keyIndex) => (
                        <span
                            key={`${key}-${keyIndex}`}
                            className="min-w-[1.85em] h-[1.85em] px-[0.55em] rounded-[0.42em] border border-white/25 text-white font-semibold flex items-center justify-center shadow-[0_0.45em_1.1em_rgba(0,0,0,.38)]"
                            style={{ backgroundColor: `rgba(15,15,18,${config.backgroundOpacity / 100})` }}
                        >
                            {key}
                        </span>
                    ))}
                </div>
            ))}
        </div>
    );
}
