"use client";

import { useCallback, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { Player } from "@remotion/player";
import { Icon } from "@iconify/react";
import { TitleCard } from "@/remotion/compositions/TitleCard";
import { Chapter } from "@/remotion/compositions/Chapter";
import { Outro } from "@/remotion/compositions/Outro";
import { LowerThird } from "@/remotion/compositions/LowerThird";
import {
    REMOTION_COMPOSITIONS,
    REMOTION_COMPOSITION_LIST,
    REMOTION_FPS,
    type RemotionCompositionId,
} from "@/remotion/registry";
import { renderRemotionClip, renderRemotionOverlay } from "@/lib/remotion-render-client";
import type { CanvasElement, VideoOverlayElement } from "@/types/canvas-elements.types";

interface TitlesMenuProps {
    // Renders the title and appends it to the video track.
    onAddTitleClip: (file: File) => Promise<void> | void;
    // Overlay templates composite over the recording instead of joining the track.
    onAddTitleOverlay?: (dataUrl: string, durationSeconds: number, compositionId: string) => Promise<void> | void;
    // Keeps the title matched to the project's output size.
    exportWidth?: number;
    exportHeight?: number;
    // Lets an already-placed overlay have its timeline window retimed.
    selectedElement?: CanvasElement | null;
    onUpdateElement?: (id: string, updates: Partial<CanvasElement>) => void;
    videoDuration?: number;
}

// The Player renders the exact components the server renders, so preview and
// export cannot drift.
const COMPONENTS: Record<RemotionCompositionId, React.FC<never>> = {
    "title-card": TitleCard as React.FC<never>,
    chapter: Chapter as React.FC<never>,
    outro: Outro as React.FC<never>,
    "lower-third": LowerThird as React.FC<never>,
};

const PREVIEW_WIDTH = 1920;
const PREVIEW_HEIGHT = 1080;
const MIN_SECONDS = 1;
const MAX_SECONDS = 15;

export function TitlesMenu({ onAddTitleClip, onAddTitleOverlay, exportWidth, exportHeight, selectedElement, onUpdateElement, videoDuration = 0 }: TitlesMenuProps) {
    const t = useTranslations("titles");
    const [compositionId, setCompositionId] = useState<RemotionCompositionId>("title-card");
    // Props are kept per composition so switching templates does not lose edits.
    const [propsById, setPropsById] = useState<Record<string, Record<string, unknown>>>(() =>
        Object.fromEntries(
            REMOTION_COMPOSITION_LIST.map((entry) => [entry.id, { ...entry.defaultProps }]),
        ),
    );
    const [secondsById, setSecondsById] = useState<Record<string, number>>(() =>
        Object.fromEntries(
            REMOTION_COMPOSITION_LIST.map((entry) => [
                entry.id,
                entry.defaultDurationInFrames / REMOTION_FPS,
            ]),
        ),
    );
    const [status, setStatus] = useState<"idle" | "rendering" | "error">("idle");
    const [error, setError] = useState<string | null>(null);

    const definition = REMOTION_COMPOSITIONS[compositionId];
    const props = propsById[compositionId];
    const seconds = secondsById[compositionId];

    const durationInFrames = Math.max(
        MIN_SECONDS * REMOTION_FPS,
        Math.min(MAX_SECONDS * REMOTION_FPS, Math.round(seconds * REMOTION_FPS)),
    );

    const setProp = useCallback((key: string, value: string) => {
        setPropsById((prev) => ({ ...prev, [compositionId]: { ...prev[compositionId], [key]: value } }));
    }, [compositionId]);

    const inputProps = useMemo(() => props, [props]);

    const handleAdd = useCallback(async () => {
        setStatus("rendering");
        setError(null);
        try {
            if (definition.kind === "overlay") {
                const dataUrl = await renderRemotionOverlay({
                    compositionId,
                    props,
                    durationInFrames,
                    width: Math.round(exportWidth || PREVIEW_WIDTH),
                    height: Math.round(exportHeight || PREVIEW_HEIGHT),
                    fps: REMOTION_FPS,
                });
                await onAddTitleOverlay?.(dataUrl, durationInFrames / REMOTION_FPS, compositionId);
                setStatus("idle");
                return;
            }
            const file = await renderRemotionClip({
                compositionId,
                props,
                durationInFrames,
                width: Math.round(exportWidth || PREVIEW_WIDTH),
                height: Math.round(exportHeight || PREVIEW_HEIGHT),
                fps: REMOTION_FPS,
            });
            await onAddTitleClip(file);
            setStatus("idle");
        } catch (cause) {
            setStatus("error");
            setError(cause instanceof Error ? cause.message : t("renderFailed"));
        }
    }, [compositionId, definition.kind, props, durationInFrames, exportWidth, exportHeight, onAddTitleClip, onAddTitleOverlay, t]);

    const selectedOverlay = selectedElement && selectedElement.type === "videoOverlay"
        ? (selectedElement as VideoOverlayElement)
        : null;

    const retime = (updates: Partial<VideoOverlayElement>) => {
        if (selectedOverlay && onUpdateElement) onUpdateElement(selectedOverlay.id, updates as Partial<CanvasElement>);
    };

    return (
        <div className="flex flex-col gap-4 p-4">
            {selectedOverlay && (
                <div className="flex flex-col gap-3 rounded-xl border border-blue-500/30 bg-blue-50/60 p-3">
                    <p className="text-xs font-semibold text-slate-700">{t("timingTitle")}</p>
                    <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
                        {t("startsAt", { seconds: selectedOverlay.startTime.toFixed(1) })}
                        <input
                            type="range"
                            min={0}
                            max={Math.max(0.1, videoDuration || selectedOverlay.endTime)}
                            step={0.1}
                            value={selectedOverlay.startTime}
                            onChange={(event) => {
                                const start = Number(event.target.value);
                                const span = selectedOverlay.endTime - selectedOverlay.startTime;
                                retime({ startTime: start, endTime: start + span });
                            }}
                            className="w-full accent-blue-600"
                        />
                    </label>
                    <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
                        {t("showsFor", { seconds: (selectedOverlay.endTime - selectedOverlay.startTime).toFixed(1) })}
                        <input
                            type="range"
                            min={0.2}
                            max={MAX_SECONDS}
                            step={0.1}
                            value={selectedOverlay.endTime - selectedOverlay.startTime}
                            onChange={(event) => retime({ endTime: selectedOverlay.startTime + Number(event.target.value) })}
                            className="w-full accent-blue-600"
                        />
                    </label>
                    <p className="text-[11px] text-slate-500">{t("timingHint")}</p>
                </div>
            )}

            <div className="flex gap-1 rounded-lg bg-black/[0.05] p-1" role="tablist" aria-label={t("templatesLabel")}>
                {REMOTION_COMPOSITION_LIST.map((entry) => (
                    <button
                        key={entry.id}
                        type="button"
                        role="tab"
                        aria-selected={compositionId === entry.id}
                        onClick={() => setCompositionId(entry.id)}
                        className={`flex-1 rounded-md px-2 py-1.5 text-xs font-semibold transition-colors ${
                            compositionId === entry.id
                                ? "bg-white text-slate-900 shadow-sm"
                                : "text-slate-500 hover:text-slate-800"
                        }`}
                    >
                        {t(`templates.${entry.id}`)}
                    </button>
                ))}
            </div>

            <div className="overflow-hidden rounded-xl border border-black/10 bg-black">
                <Player
                    // Remount on template change so the Player picks up the new component.
                    key={compositionId}
                    component={COMPONENTS[compositionId]}
                    inputProps={inputProps as never}
                    durationInFrames={durationInFrames}
                    compositionWidth={PREVIEW_WIDTH}
                    compositionHeight={PREVIEW_HEIGHT}
                    fps={REMOTION_FPS}
                    style={{ width: "100%" }}
                    controls
                    loop
                />
            </div>

            {definition.fields.map((field) => (
                field.type === "text" ? (
                    <label key={field.key} className="flex flex-col gap-1 text-xs font-medium text-slate-600">
                        {t(`fields.${field.key}`)}
                        <input
                            value={String(props[field.key] ?? "")}
                            onChange={(event) => setProp(field.key, event.target.value)}
                            maxLength={field.maxLength}
                            className="rounded-lg border border-black/10 px-3 py-2 text-sm text-slate-900 outline-none focus:border-blue-500"
                        />
                    </label>
                ) : null
            ))}

            <div className="flex gap-3">
                {definition.fields.filter((field) => field.type === "color").map((field) => (
                    <label key={field.key} className="flex flex-1 flex-col gap-1 text-xs font-medium text-slate-600">
                        {t(`fields.${field.key}`)}
                        <input
                            type="color"
                            value={String(props[field.key] ?? "#000000")}
                            onChange={(event) => setProp(field.key, event.target.value)}
                            className="h-9 w-full cursor-pointer rounded-lg border border-black/10 bg-transparent"
                        />
                    </label>
                ))}
            </div>

            <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
                {t("duration", { seconds: seconds.toFixed(1) })}
                <input
                    type="range"
                    min={MIN_SECONDS}
                    max={MAX_SECONDS}
                    step={0.5}
                    value={seconds}
                    onChange={(event) =>
                        setSecondsById((prev) => ({ ...prev, [compositionId]: Number(event.target.value) }))
                    }
                    className="w-full accent-blue-600"
                />
            </label>

            <button
                type="button"
                onClick={handleAdd}
                disabled={status === "rendering"}
                className="flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
                {status === "rendering"
                    ? <><Icon icon="eos-icons:loading" className="h-4 w-4 animate-spin" aria-hidden="true" />{t("rendering")}</>
                    : <><Icon icon="solar:add-square-bold-duotone" className="h-4 w-4" aria-hidden="true" />{t(definition.kind === "overlay" ? "addOverlay" : "addClip")}</>}
            </button>

            {error && <p className="text-xs text-red-600">{error}</p>}
            <p className="text-[11px] leading-relaxed text-slate-500">
                {t(definition.kind === "overlay" ? "hintOverlay" : "hintClip")}
            </p>
        </div>
    );
}

export default TitlesMenu;
