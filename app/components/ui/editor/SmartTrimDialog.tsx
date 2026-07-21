"use client";

import { useEffect, useMemo, useState } from "react";
import { Icon } from "@iconify/react";
import * as Dialog from "@radix-ui/react-dialog";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { extractAudioEnergy } from "@/lib/media-audio-energy";
import {
  buildKeepRanges,
  DEFAULT_SMART_TRIM_SETTINGS,
  normalizeCutRanges,
  planSmartTrim,
  type AudioEnergyWindow,
  type SmartTrimSettings,
  type TimeRange,
} from "@/lib/smart-trim";

interface Props {
  open: boolean;
  blob: Blob | null;
  clipName: string;
  sourceStart: number;
  sourceEnd: number;
  onClose: () => void;
  onApply: (keeps: TimeRange[], cuts: TimeRange[]) => void;
}

function rangeId(range: TimeRange): string {
  return `${range.start.toFixed(3)}:${range.end.toFixed(3)}`;
}

function formatSeconds(value: number): string {
  const minutes = Math.floor(value / 60);
  const seconds = Math.max(0, value - minutes * 60);
  return `${minutes}:${seconds.toFixed(1).padStart(4, "0")}`;
}

export function SmartTrimDialog({ open, blob, clipName, sourceStart, sourceEnd, onClose, onApply }: Props) {
  const t = useTranslations("smartTrim");
  const [settings, setSettings] = useState<SmartTrimSettings>(DEFAULT_SMART_TRIM_SETTINGS);
  const [windows, setWindows] = useState<AudioEnergyWindow[]>([]);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [analyzing, setAnalyzing] = useState(open && !!blob);
  const [excludedCuts, setExcludedCuts] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    queueMicrotask(() => {
      if (controller.signal.aborted) return;
      setWindows([]);
      setProgress(0);
      setError(null);
      setExcludedCuts(new Set());
      setSettings(DEFAULT_SMART_TRIM_SETTINGS);
      setAnalyzing(!!blob);
      if (!blob) return;
      extractAudioEnergy(blob, sourceStart, sourceEnd, {
        signal: controller.signal,
        onProgress: setProgress,
      }).then(setWindows).catch((cause) => {
        if (controller.signal.aborted) return;
        setError(cause instanceof Error ? cause.message : t("errors.analysis"));
      }).finally(() => {
        if (!controller.signal.aborted) setAnalyzing(false);
      });
    });
    return () => controller.abort();
  }, [blob, open, sourceEnd, sourceStart, t]);

  const plan = useMemo(
    () => planSmartTrim(windows, sourceStart, sourceEnd, settings),
    [settings, sourceEnd, sourceStart, windows]
  );

  const acceptedCuts = plan.cuts.filter((cut) => !excludedCuts.has(rangeId(cut)));
  const appliedCuts = normalizeCutRanges(acceptedCuts, sourceStart, sourceEnd);
  const saved = appliedCuts.reduce((sum, cut) => sum + cut.end - cut.start, 0);

  return (
    <Dialog.Root open={open} onOpenChange={(nextOpen) => { if (!nextOpen) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[10020] bg-black/75 backdrop-blur-md" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-[10021] flex max-h-[min(760px,calc(100vh-2rem))] w-[calc(100%-2rem)] max-w-2xl -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#111114] shadow-2xl">
        <div className="flex items-start justify-between border-b border-white/10 px-5 py-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="flex size-8 items-center justify-center rounded-lg bg-[#00A3FF]/12 text-[#54BEFA]"><Icon icon="solar:magic-stick-3-bold" className="size-4" /></span>
              <Dialog.Title className="text-base font-semibold text-white">{t("title")}</Dialog.Title>
            </div>
            <Dialog.Description className="mt-1 max-w-lg truncate text-xs text-neutral-500">{clipName}</Dialog.Description>
          </div>
          <Dialog.Close asChild><button type="button" className="flex size-8 items-center justify-center rounded-full text-neutral-400 hover:bg-white/10 hover:text-white" aria-label={t("close")}><Icon icon="material-symbols:close-rounded" className="size-5" /></button></Dialog.Close>
        </div>

        <div className="overflow-y-auto p-5">
          {analyzing ? (
            <div className="flex min-h-64 flex-col items-center justify-center text-center">
              <div className="relative mb-5 size-16 rounded-full border-4 border-white/5 border-t-[#00A3FF] animate-spin" />
              <p className="font-medium text-white">{t("analyzing")}</p>
              <p className="mt-1 text-xs text-neutral-500">{t("localOnly")}</p>
              <div className="mt-5 h-1.5 w-56 overflow-hidden rounded-full bg-white/5"><div className="h-full rounded-full bg-[#00A3FF] transition-[width]" style={{ width: `${Math.round(progress * 100)}%` }} /></div>
            </div>
          ) : error ? (
            <div className="rounded-xl border border-red-400/20 bg-red-400/5 p-4 text-sm text-red-200" role="alert">{error}</div>
          ) : (
            <div className="space-y-5">
              <div className="grid grid-cols-3 gap-3">
                <div className="rounded-xl border border-white/10 bg-white/[0.025] p-3"><p className="text-[10px] uppercase tracking-wider text-neutral-500">{t("summary.sections")}</p><p className="mt-1 text-xl font-semibold text-white">{acceptedCuts.length}</p></div>
                <div className="rounded-xl border border-white/10 bg-white/[0.025] p-3"><p className="text-[10px] uppercase tracking-wider text-neutral-500">{t("summary.removed")}</p><p className="mt-1 text-xl font-semibold text-[#54BEFA]">{formatSeconds(saved)}</p></div>
                <div className="rounded-xl border border-white/10 bg-white/[0.025] p-3"><p className="text-[10px] uppercase tracking-wider text-neutral-500">{t("summary.result")}</p><p className="mt-1 text-xl font-semibold text-white">{formatSeconds(Math.max(0, plan.originalDuration - saved))}</p></div>
              </div>

              <div className="grid gap-4 rounded-xl border border-white/10 bg-black/15 p-4 sm:grid-cols-3">
                <label className="space-y-2 text-xs text-neutral-300"><span className="flex justify-between"><span>{t("controls.minimum")}</span><span className="text-neutral-500">{settings.minimumSilence.toFixed(2)}s</span></span><input type="range" min="0.35" max="2.5" step="0.05" value={settings.minimumSilence} onChange={(event) => setSettings((current) => ({ ...current, minimumSilence: Number(event.target.value) }))} className="w-full accent-[#00A3FF]" /></label>
                <label className="space-y-2 text-xs text-neutral-300"><span className="flex justify-between"><span>{t("controls.padding")}</span><span className="text-neutral-500">{settings.padding.toFixed(2)}s</span></span><input type="range" min="0" max="0.4" step="0.02" value={settings.padding} onChange={(event) => setSettings((current) => ({ ...current, padding: Number(event.target.value) }))} className="w-full accent-[#00A3FF]" /></label>
                <label className="space-y-2 text-xs text-neutral-300"><span className="flex justify-between"><span>{t("controls.sensitivity")}</span><span className="text-neutral-500">{Math.round(settings.sensitivity * 100)}%</span></span><input type="range" min="0" max="1" step="0.05" value={settings.sensitivity} onChange={(event) => setSettings((current) => ({ ...current, sensitivity: Number(event.target.value) }))} className="w-full accent-[#00A3FF]" /></label>
              </div>

              <div>
                <div className="mb-2 flex items-center justify-between"><h3 className="text-xs font-semibold uppercase tracking-wider text-neutral-400">{t("review")}</h3>{plan.cuts.length > 0 && <button onClick={() => setExcludedCuts(acceptedCuts.length === plan.cuts.length ? new Set(plan.cuts.map(rangeId)) : new Set())} className="text-xs text-[#54BEFA] hover:text-white">{acceptedCuts.length === plan.cuts.length ? t("select.none") : t("select.all")}</button>}</div>
                {plan.cuts.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-white/10 p-7 text-center"><Icon icon="solar:check-circle-bold" className="mx-auto size-7 text-emerald-400" /><p className="mt-2 text-sm font-medium text-white">{t("empty.title")}</p><p className="mt-1 text-xs text-neutral-500">{t("empty.description")}</p></div>
                ) : (
                  <div className="max-h-60 space-y-2 overflow-y-auto pr-1">
                    {plan.cuts.map((cut, index) => {
                      const id = rangeId(cut);
                      const checked = !excludedCuts.has(id);
                      return <label key={id} className={`flex cursor-pointer items-center gap-3 rounded-lg border px-3 py-2.5 transition-colors ${checked ? "border-[#00A3FF]/30 bg-[#00A3FF]/7" : "border-white/5 bg-white/[0.02] opacity-60"}`}><input type="checkbox" checked={checked} onChange={() => setExcludedCuts((current) => { const next = new Set(current); if (next.has(id)) next.delete(id); else next.add(id); return next; })} className="accent-[#00A3FF]" /><span className="flex-1 text-xs text-neutral-300">{t("section", { index: index + 1 })}</span><span className="font-mono text-[11px] text-neutral-500">{formatSeconds(cut.start - sourceStart)}–{formatSeconds(cut.end - sourceStart)}</span><span className="w-12 text-right text-[11px] text-neutral-400">−{(cut.end - cut.start).toFixed(1)}s</span></label>;
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-white/10 bg-[#0d0d10] px-5 py-4">
          <p className="hidden text-xs text-neutral-500 sm:block">{t("nonDestructive")}</p>
          <div className="ml-auto flex gap-2"><Button variant="outline" onClick={onClose}>{t("cancel")}</Button><Button variant="primary" disabled={analyzing || !!error || appliedCuts.length === 0} onClick={() => onApply(buildKeepRanges(appliedCuts, sourceStart, sourceEnd), appliedCuts)} className="gap-2"><Icon icon="solar:magic-stick-3-bold" className="size-4" />{t("apply", { count: appliedCuts.length })}</Button></div>
        </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
