"use client";

import { Icon } from "@iconify/react";
import { useCallback, useRef, useState } from "react";
import type { AudioMenuProps, AudioTrack } from "@/types/audio.types";
import { AudioTrimModal } from "./AudioTrimModal";
import { Button } from "@/components/ui/button";
import { TooltipAction } from "@/components/ui/tooltip-action";
import { TrackVolumeSlider } from "@/components/ui/TrackVolumeSlider";
import { useTranslations } from "next-intl";

export function AudioMenu({
    audioTracks,
    uploadedAudios,
    videoDuration,
    onAudioUpload,
    onUpdateAudioTrack,
    onDeleteAudioTrack,
    enhancement,
    onEnhancementChange,
}: AudioMenuProps) {
    const t = useTranslations("audioMenu");
    const fileInputRef = useRef<HTMLInputElement>(null);
    const [selectedTrackId, setSelectedTrackId] = useState<string | null>(null);
    const [trimModalOpen, setTrimModalOpen] = useState(false);
    const [trimModalTrack, setTrimModalTrack] = useState<AudioTrack | null>(null);

    const handleFileSelect = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        const SUPPORTED_AUDIO_FORMATS = [
            'audio/mpeg', 'audio/mp3', 'audio/wav', 'audio/wave',
            'audio/x-wav', 'audio/ogg', 'audio/aac', 'audio/m4a', 'audio/x-m4a'
        ];

        if (!SUPPORTED_AUDIO_FORMATS.includes(file.type) &&
            !['.mp3', '.wav', '.ogg', '.aac', '.m4a'].some(ext => file.name.toLowerCase().endsWith(ext))) {
            alert(t("errors.unsupportedFormat"));
            return;
        }

        const MAX_AUDIO_FILE_SIZE = 10 * 1024 * 1024;
        if (file.size > MAX_AUDIO_FILE_SIZE) {
            alert(t("errors.fileTooLarge"));
            return;
        }

        onAudioUpload(file);

        if (fileInputRef.current) {
            fileInputRef.current.value = "";
        }
    }, [onAudioUpload, t]);

    const formatDuration = (seconds: number) => {
        const mins = Math.floor(seconds / 60);
        const secs = Math.floor(seconds % 60);
        return `${mins}:${secs.toString().padStart(2, '0')}`;
    };

    const [isDragOver, setIsDragOver] = useState(false);

    const handleDragOver = useCallback((e: React.DragEvent) => {
        e.preventDefault();
        setIsDragOver(true);
    }, []);

    const handleDragLeave = useCallback((e: React.DragEvent) => {
        e.preventDefault();
        setIsDragOver(false);
    }, []);

    const handleDrop = useCallback((e: React.DragEvent) => {
        e.preventDefault();
        setIsDragOver(false);
        const file = e.dataTransfer.files?.[0];
        if (!file) return;

        const SUPPORTED_AUDIO_FORMATS = [
            'audio/mpeg', 'audio/mp3', 'audio/wav', 'audio/wave',
            'audio/x-wav', 'audio/ogg', 'audio/aac', 'audio/m4a', 'audio/x-m4a'
        ];
        if (!SUPPORTED_AUDIO_FORMATS.includes(file.type) &&
            !['.mp3', '.wav', '.ogg', '.aac', '.m4a'].some(ext => file.name.toLowerCase().endsWith(ext))) {
            alert(t("errors.unsupportedFormat"));
            return;
        }
        const MAX_AUDIO_FILE_SIZE = 10 * 1024 * 1024;
        if (file.size > MAX_AUDIO_FILE_SIZE) {
            alert(t("errors.fileTooLarge"));
            return;
        }
        onAudioUpload(file);
    }, [onAudioUpload, t]);

    return (
        <div className="p-4 flex flex-col gap-5">
            <div className="flex items-center gap-2 text-white font-medium">
                <Icon icon="mdi:volume-high" width="20" aria-hidden="true" />
                <span>{t("title")}</span>
            </div>

            <section className="rounded-2xl border border-black/[0.07] bg-slate-50/90 p-3.5 shadow-sm" aria-labelledby="studio-audio-title">
                <div className="flex items-start justify-between gap-3">
                    <div>
                        <div id="studio-audio-title" className="flex items-center gap-2 text-sm font-semibold text-slate-950">
                            <span className="grid size-7 place-items-center rounded-lg bg-blue-600 text-white shadow-sm">
                                <Icon icon="solar:magic-stick-3-bold" width="15" aria-hidden="true" />
                            </span>
                            {t("studio.title")}
                        </div>
                        <p className="mt-1.5 text-[11px] leading-relaxed text-slate-500">{t("studio.description")}</p>
                    </div>
                    <button
                        type="button"
                        role="switch"
                        aria-checked={enhancement.enabled}
                        onClick={() => onEnhancementChange({ enabled: !enhancement.enabled })}
                        className={`relative mt-1 h-6 w-10 shrink-0 rounded-full border transition-colors ${enhancement.enabled ? "border-blue-600 bg-blue-600" : "border-black/[0.10] bg-slate-200"}`}
                        aria-label={t("studio.enable")}
                    >
                        <span className={`absolute top-0.5 size-4.5 rounded-full bg-white shadow-sm transition-transform ${enhancement.enabled ? "translate-x-4.5" : "translate-x-0.5"}`} />
                    </button>
                </div>

                <div className={`mt-3 space-y-1 transition-opacity ${enhancement.enabled ? "opacity-100" : "opacity-45"}`}>
                    {([
                        ["noiseReduction", "solar:wind-bold-duotone"],
                        ["voiceClarity", "solar:microphone-3-bold-duotone"],
                        ["loudnessNormalization", "solar:soundwave-bold-duotone"],
                    ] as const).map(([key, icon]) => (
                        <button
                            key={key}
                            type="button"
                            disabled={!enhancement.enabled}
                            aria-pressed={enhancement[key]}
                            onClick={() => onEnhancementChange({ [key]: !enhancement[key] })}
                            className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-xs text-slate-600 hover:bg-white disabled:cursor-not-allowed"
                        >
                            <Icon icon={icon} width="15" className="text-slate-400" aria-hidden="true" />
                            <span className="flex-1">{t(`studio.${key}`)}</span>
                            <span className={`grid size-4 place-items-center rounded border ${enhancement[key] ? "border-blue-600 bg-blue-600 text-white" : "border-slate-300 bg-white text-transparent"}`}>
                                <Icon icon="lucide:check" width="11" aria-hidden="true" />
                            </span>
                        </button>
                    ))}
                </div>

                <label className={`mt-3 block border-t border-black/[0.06] pt-3 transition-opacity ${enhancement.enabled && enhancement.noiseReduction ? "opacity-100" : "opacity-45"}`}>
                    <span className="mb-2 flex items-center justify-between text-[11px] font-medium text-slate-500">
                        <span>{t("studio.intensity")}</span>
                        <span className="font-mono">{Math.round(enhancement.intensity * 100)}%</span>
                    </span>
                    <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        value={enhancement.intensity}
                        disabled={!enhancement.enabled || !enhancement.noiseReduction}
                        onChange={(event) => onEnhancementChange({ intensity: Number(event.target.value) })}
                        className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-slate-200 accent-blue-600 disabled:cursor-not-allowed"
                    />
                </label>
                <p className="mt-2 text-[10px] leading-relaxed text-slate-400">{t("studio.exportNote")}</p>
            </section>

            <div
                className={`flex flex-col items-center justify-center w-full rounded-lg transition-colors ${isDragOver ? "bg-blue-500/10 ring-1 ring-blue-500/40" : ""
                    }`}
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
            >
                <input
                    ref={fileInputRef}
                    type="file"
                    accept=".mp3,.wav,.ogg,.aac,.m4a,audio/*"
                    onChange={handleFileSelect}
                    className="hidden"
                    aria-label={t("uploadButton")}
                />
                <Button
                    variant="outline"
                    className="w-full text-sm"
                    onClick={() => fileInputRef.current?.click()}
                    aria-label={t("uploadButton")}
                >
                    <Icon icon="solar:upload-minimalistic-outline" width="14" />
                    <span>{t("uploadButton")}</span>
                </Button>
                <p className="text-xs text-white/40 mt-2 text-center">
                    {t("uploadHint")}
                </p>
            </div>

            {audioTracks.length > 0 && (
                <div className="flex flex-col gap-2">
                    <div className="text-xs font-medium text-white/70 flex items-center gap-2">
                        <Icon icon="mdi:timeline-clock" width="14" />
                        <span>{t("timelineTracks", { count: audioTracks.length })}</span>
                    </div>
                    <div className="flex flex-col gap-2">
                        {audioTracks.map((track) => {
                            const isSelected = selectedTrackId === track.id;
                            const exceedsVideoDuration = (track.startTime + track.duration) > videoDuration;

                            return (
                                <div
                                    key={track.id}
                                    className={`bg-[#09090B] border squircle-element p-3 transition-all ${isSelected
                                        ? "border-blue-500/50 bg-blue-500/5"
                                        : "border-white/5 hover:border-white/10"
                                        }`}
                                    onClick={() => setSelectedTrackId(isSelected ? null : track.id)}
                                >
                                    <div className="flex items-start justify-between gap-2 mb-2">
                                        <div className="flex-1 min-w-0">
                                            <div className="text-sm text-white font-medium truncate">
                                                {track.name}
                                            </div>
                                            <div className="text-xs text-white/40 mt-0.5">
                                                {t("start")}: {formatDuration(track.startTime)} • {t("duration")}: {formatDuration(track.duration)}
                                            </div>
                                            {exceedsVideoDuration && (
                                                <div className="text-xs text-orange-400 mt-1 flex items-center gap-1">
                                                    <Icon icon="mdi:alert" width="12" />
                                                    {t("exceedsDuration")}
                                                </div>
                                            )}
                                        </div>
                                        <div className="flex items-center gap-1">
                                            <TooltipAction label={t("trimAction")}>
                                                <button
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        setTrimModalTrack(track);
                                                        setTrimModalOpen(true);
                                                    }}
                                                    className="p-1.5 rounded text-white/40 hover:text-blue-400 hover:bg-blue-500/10 transition-all"
                                                >
                                                    <Icon icon="mdi:content-cut" width="16" />
                                                </button>
                                            </TooltipAction>
                                            <TooltipAction label={t("deleteAction")}>
                                                <button
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        onDeleteAudioTrack(track.id);
                                                        if (selectedTrackId === track.id) {
                                                            setSelectedTrackId(null);
                                                        }
                                                    }}
                                                    className="p-1.5 rounded text-white/40 hover:text-red-400 hover:bg-red-500/10 transition-all"
                                                >
                                                    <Icon icon="material-symbols:delete-outline-rounded" width="16" />
                                                </button>
                                            </TooltipAction>
                                        </div>
                                    </div>

                                        <div className="flex flex-col gap-3 pt-2 border-t border-white/5 animate-in fade-in duration-150">
                                            <TrackVolumeSlider
                                                track={track}
                                                onUpdateAudioTrack={onUpdateAudioTrack}
                                            />
                                        </div>
                                </div>
                            );
                        })}
                    </div>
                </div>
            )}

            {audioTracks.length === 0 && (
                <div className="text-center py-8 px-4 text-white/40" role="status">
                    <Icon icon="mdi:music-note-off" width="48" className="mx-auto mb-3 opacity-30" aria-hidden="true" />
                    <p className="text-sm">{t("noTracks")}</p>
                    <p className="text-xs mt-1">{t("noTracksHint")}</p>
                </div>
            )}

            {trimModalOpen && trimModalTrack && (() => {
                const originalAudio = uploadedAudios.find(a => a.id === trimModalTrack.audioId);
                if (!originalAudio) return null;

                return (
                    <AudioTrimModal
                        key={trimModalTrack.id}
                        isOpen={trimModalOpen}
                        audioName={trimModalTrack.name}
                        audioUrl={originalAudio.url}
                        audioDuration={originalAudio.duration}
                        initialTrimStart={trimModalTrack.trimStart ?? 0}
                        initialTrimEnd={(trimModalTrack.trimStart ?? 0) + trimModalTrack.duration}
                        onConfirm={(trimStart, trimEnd) => {
                            onUpdateAudioTrack(trimModalTrack.id, {
                                duration: trimEnd - trimStart,
                                trimStart: trimStart,
                            });
                            setTrimModalOpen(false);
                            setTrimModalTrack(null);
                        }}
                        onCancel={() => {
                            setTrimModalOpen(false);
                            setTrimModalTrack(null);
                        }}
                    />
                );
            })()}
        </div>
    );
}
