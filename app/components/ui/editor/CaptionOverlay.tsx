"use client";

import { getCaptionAnimationState } from "@/lib/captions";
import type { CaptionConfig, CaptionCue } from "@/types/caption.types";

export function CaptionOverlay({ cue, config, time }: { cue: CaptionCue | null; config: CaptionConfig; time: number }) {
    if (!cue || !config.enabled) return null;
    const state = getCaptionAnimationState(cue, time, config.animation);
    const positionClass = config.position === "top"
        ? "top-[12%]"
        : config.position === "center"
            ? "top-1/2 -translate-y-1/2"
            : "bottom-[12%]";
    return (
        <div className={`pointer-events-none absolute inset-x-0 z-[10010] flex justify-center px-4 ${positionClass}`} aria-hidden="true">
            <div
                className="whitespace-pre-line rounded-[0.28em] px-[0.52em] py-[0.28em] text-center leading-[1.24] shadow-[0_0.12em_0.4em_rgba(0,0,0,0.32)]"
                style={{
                    maxWidth: `${config.maxWidth}%`,
                    fontFamily: config.fontFamily,
                    fontSize: `${config.fontSize * 100 / 1080}cqmin`,
                    fontWeight: config.fontWeight,
                    color: config.textColor,
                    backgroundColor: `color-mix(in srgb, ${config.backgroundColor} ${config.backgroundOpacity * 100}%, transparent)`,
                    opacity: state.opacity,
                    transform: `scale(${state.scale})`,
                    transformOrigin: "center",
                }}
            >
                {cue.text}
            </div>
        </div>
    );
}
