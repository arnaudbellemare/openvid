"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@iconify/react";
import { useTranslations } from "next-intl";
import type { CaptionConfig, CaptionCue } from "@/types/caption.types";
import type { TranscriptionLanguage, TranscriptionProgress } from "@/types/transcription.types";

interface CaptionsMenuProps {
    cues: CaptionCue[];
    config: CaptionConfig;
    currentTime: number;
    duration: number;
    onImport: (file: File) => Promise<number>;
    onTranscribe: (
        language: TranscriptionLanguage,
        signal: AbortSignal,
        onProgress: (progress: TranscriptionProgress) => void,
    ) => Promise<number>;
    onAdd: () => void;
    onUpdate: (id: string, updates: Partial<CaptionCue>) => void;
    onDelete: (id: string) => void;
    onConfigChange: (updates: Partial<CaptionConfig>) => void;
}

function formatTime(value: number): string {
    const minutes = Math.floor(Math.max(0, value) / 60);
    const seconds = Math.max(0, value) - minutes * 60;
    return `${minutes}:${seconds.toFixed(1).padStart(4, "0")}`;
}

export function CaptionsMenu({ cues, config, currentTime, duration, onImport, onTranscribe, onAdd, onUpdate, onDelete, onConfigChange }: CaptionsMenuProps) {
    const t = useTranslations("captions");
    const inputRef = useRef<HTMLInputElement>(null);
    const [status, setStatus] = useState<string | null>(null);
    const [language, setLanguage] = useState<TranscriptionLanguage>("auto");
    const [progress, setProgress] = useState<TranscriptionProgress | null>(null);
    const transcriptionControllerRef = useRef<AbortController | null>(null);

    useEffect(() => () => transcriptionControllerRef.current?.abort(), []);

    const handleFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        event.target.value = "";
        if (!file) return;
        try {
            const count = await onImport(file);
            setStatus(count > 0 ? t("imported", { count }) : t("noCues"));
        } catch {
            setStatus(t("invalidFile"));
        }
    };

    const handleTranscribe = async () => {
        if (transcriptionControllerRef.current) {
            transcriptionControllerRef.current.abort();
            transcriptionControllerRef.current = null;
            setProgress(null);
            setStatus(t("transcription.cancelled"));
            return;
        }

        const controller = new AbortController();
        transcriptionControllerRef.current = controller;
        setStatus(null);
        setProgress({ phase: "decoding", progress: 0 });
        try {
            const count = await onTranscribe(language, controller.signal, setProgress);
            setStatus(count > 0 ? t("transcription.complete", { count }) : t("transcription.empty"));
        } catch (error) {
            if ((error as Error).name !== "AbortError") setStatus(t("transcription.error"));
        } finally {
            transcriptionControllerRef.current = null;
            setProgress(null);
        }
    };

    return (
        <div className="flex flex-col gap-5 p-4 pb-12 text-slate-700">
            <div className="flex items-center gap-2">
                <span className="flex size-8 items-center justify-center rounded-[10px] border border-blue-200/60 bg-blue-50 text-blue-600"><Icon icon="solar:subtitles-bold-duotone" className="size-5" /></span>
                <div><h2 className="text-sm font-semibold text-slate-950">{t("title")}</h2><p className="text-[11px] text-slate-500">{t("local")}</p></div>
            </div>

            <div className="grid grid-cols-2 gap-2">
                <button onClick={() => inputRef.current?.click()} className="flex items-center justify-center gap-2 rounded-[10px] border border-black/[0.08] bg-white px-3 py-2 text-xs shadow-sm transition-colors hover:bg-slate-50"><Icon icon="solar:upload-minimalistic-bold" />{t("import")}</button>
                <button onClick={onAdd} disabled={duration <= 0} className="flex items-center justify-center gap-2 rounded-[10px] bg-blue-600 px-3 py-2 text-xs font-medium text-white shadow-sm transition-colors hover:bg-blue-700 disabled:opacity-40"><Icon icon="solar:add-circle-bold" />{t("add")}</button>
                <input ref={inputRef} type="file" accept=".srt,.vtt,text/vtt,application/x-subrip,text/plain" className="hidden" onChange={handleFile} />
            </div>
            {status && <p className="rounded-[10px] border border-black/[0.06] bg-slate-50 px-3 py-2 text-[11px] text-slate-600" role="status">{status}</p>}

            <section className="rounded-2xl border border-black/[0.07] bg-slate-50/90 p-3.5 shadow-sm" aria-labelledby="local-transcript-title">
                <div className="flex items-start gap-2.5">
                    <span className="grid size-8 shrink-0 place-items-center rounded-[10px] bg-blue-600 text-white shadow-sm"><Icon icon="solar:magic-stick-3-bold" className="size-4" /></span>
                    <div>
                        <h3 id="local-transcript-title" className="text-sm font-semibold text-slate-950">{t("transcription.title")}</h3>
                        <p className="mt-1 text-[11px] leading-relaxed text-slate-500">{t("transcription.description")}</p>
                    </div>
                </div>
                <label className="mt-3 block text-[11px] font-medium text-slate-500">
                    <span>{t("transcription.language")}</span>
                    <select
                        value={language}
                        onChange={(event) => setLanguage(event.target.value as TranscriptionLanguage)}
                        disabled={progress !== null}
                        className="mt-1.5 w-full rounded-lg border border-black/[0.08] bg-white px-2.5 py-2 text-xs text-slate-800"
                    >
                        {(["auto", "english", "spanish", "russian", "korean"] as const).map((value) => <option key={value} value={value}>{t(`transcription.languages.${value}`)}</option>)}
                    </select>
                </label>
                {progress && (
                    <div className="mt-3" role="status" aria-live="polite">
                        <div className="mb-1.5 flex items-center justify-between text-[10px] text-slate-500">
                            <span>{t(`transcription.phases.${progress.phase}`)}</span>
                            <span className="font-mono">{Math.round(progress.progress * 100)}%</span>
                        </div>
                        <div className="h-1.5 overflow-hidden rounded-full bg-slate-200"><div className="h-full rounded-full bg-blue-600 transition-[width]" style={{ width: `${Math.max(3, progress.progress * 100)}%` }} /></div>
                    </div>
                )}
                <button
                    type="button"
                    onClick={handleTranscribe}
                    disabled={duration <= 0}
                    className={`mt-3 flex w-full items-center justify-center gap-2 rounded-[11px] px-3 py-2.5 text-xs font-semibold text-white shadow-sm transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${progress ? "bg-slate-700 hover:bg-slate-800" : "bg-blue-600 hover:bg-blue-700"}`}
                >
                    <Icon icon={progress ? "solar:stop-circle-bold" : "solar:microphone-3-bold-duotone"} className="size-4" />
                    {progress ? t("transcription.cancel") : t("transcription.generate")}
                </button>
                <p className="mt-2 text-[10px] leading-relaxed text-slate-400">{t("transcription.modelNote")}</p>
            </section>

            <label className="flex items-center justify-between rounded-[10px] border border-black/[0.07] bg-white px-3 py-2 text-xs shadow-sm">
                <span>{t("show")}</span>
                <input type="checkbox" checked={config.enabled} onChange={(event) => onConfigChange({ enabled: event.target.checked })} className="size-4 accent-blue-600" />
            </label>

            <section className="space-y-3">
                <h3 className="text-[10px] font-semibold uppercase tracking-widest text-slate-400">{t("style")}</h3>
                <div className="grid grid-cols-2 gap-2">
                    <label className="space-y-1 text-[11px] text-slate-500"><span>{t("position")}</span><select value={config.position} onChange={(event) => onConfigChange({ position: event.target.value as CaptionConfig["position"] })} className="w-full rounded-md border border-black/[0.08] bg-white px-2 py-2 text-xs text-slate-800"><option value="top">{t("positions.top")}</option><option value="center">{t("positions.center")}</option><option value="bottom">{t("positions.bottom")}</option></select></label>
                    <label className="space-y-1 text-[11px] text-slate-500"><span>{t("animation")}</span><select value={config.animation} onChange={(event) => onConfigChange({ animation: event.target.value as CaptionConfig["animation"] })} className="w-full rounded-md border border-black/[0.08] bg-white px-2 py-2 text-xs text-slate-800"><option value="none">{t("animations.none")}</option><option value="fade">{t("animations.fade")}</option><option value="pop">{t("animations.pop")}</option></select></label>
                    <label className="space-y-1 text-[11px] text-slate-500"><span>{t("textColor")}</span><input type="color" value={config.textColor} onChange={(event) => onConfigChange({ textColor: event.target.value })} className="h-9 w-full rounded-md border border-black/[0.08] bg-white" /></label>
                    <label className="space-y-1 text-[11px] text-slate-500"><span>{t("backgroundColor")}</span><input type="color" value={config.backgroundColor} onChange={(event) => onConfigChange({ backgroundColor: event.target.value })} className="h-9 w-full rounded-md border border-black/[0.08] bg-white" /></label>
                </div>
                <label className="block space-y-1 text-[11px] text-slate-500"><span className="flex justify-between"><span>{t("size")}</span><span>{config.fontSize}px</span></span><input type="range" min="28" max="96" step="2" value={config.fontSize} onChange={(event) => onConfigChange({ fontSize: Number(event.target.value) })} className="w-full accent-blue-600" /></label>
                <label className="block space-y-1 text-[11px] text-slate-500"><span className="flex justify-between"><span>{t("backgroundOpacity")}</span><span>{Math.round(config.backgroundOpacity * 100)}%</span></span><input type="range" min="0" max="1" step="0.05" value={config.backgroundOpacity} onChange={(event) => onConfigChange({ backgroundOpacity: Number(event.target.value) })} className="w-full accent-blue-600" /></label>
            </section>

            <section className="space-y-3">
                <div className="flex items-center justify-between"><h3 className="text-[10px] font-semibold uppercase tracking-widest text-slate-400">{t("cues")}</h3><span className="font-mono text-[10px] text-slate-400">{formatTime(currentTime)} / {formatTime(duration)}</span></div>
                {cues.length === 0 ? <div className="rounded-xl border border-dashed border-black/[0.10] bg-white/60 p-5 text-center text-xs text-slate-400">{t("empty")}</div> : (
                    <div className="space-y-2">
                        {cues.map((cue) => (
                            <article key={cue.id} className={`rounded-xl border p-3 transition-colors ${currentTime >= cue.startTime && currentTime < cue.endTime ? "border-blue-300 bg-blue-50" : "border-black/[0.07] bg-white"}`}>
                                <textarea value={cue.text} maxLength={500} rows={2} onChange={(event) => onUpdate(cue.id, { text: event.target.value })} className="w-full resize-none rounded-md border border-black/[0.08] bg-slate-50 px-2 py-1.5 text-xs text-slate-800 outline-none focus:border-blue-400" aria-label={t("cueText")} />
                                <div className="mt-2 flex items-center gap-1.5">
                                    <input type="number" min="0" max={duration} step="0.1" value={Number(cue.startTime.toFixed(2))} onChange={(event) => onUpdate(cue.id, { startTime: Number(event.target.value) })} className="min-w-0 flex-1 rounded border border-black/[0.08] bg-slate-50 px-1.5 py-1 text-[11px]" aria-label={t("start")} />
                                    <span className="text-slate-300">→</span>
                                    <input type="number" min="0" max={duration} step="0.1" value={Number(cue.endTime.toFixed(2))} onChange={(event) => onUpdate(cue.id, { endTime: Number(event.target.value) })} className="min-w-0 flex-1 rounded border border-black/[0.08] bg-slate-50 px-1.5 py-1 text-[11px]" aria-label={t("end")} />
                                    <button onClick={() => onDelete(cue.id)} className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600" aria-label={t("delete")}><Icon icon="solar:trash-bin-trash-bold" /></button>
                                </div>
                            </article>
                        ))}
                    </div>
                )}
            </section>
        </div>
    );
}
