"use client";

import { Icon } from "@iconify/react";
import { useTranslations } from "next-intl";
import type { CursorConfig } from "@/types/cursor.types";
import type { KeystrokeConfig, KeystrokePosition } from "@/types/keystroke.types";
import { SliderControl } from "../../../../components/ui/SliderControl";
import { Toggle } from "@/components/ui/toggle";

interface CursorMenuProps {
    cursorAvailable: boolean;
    config: CursorConfig;
    onChange: (updates: Partial<CursorConfig>) => void;
    keystrokeAvailable: boolean;
    keystrokeConfig: KeystrokeConfig;
    onKeystrokeChange: (updates: Partial<KeystrokeConfig>) => void;
}

export function CursorMenu({
    cursorAvailable, config, onChange,
    keystrokeAvailable, keystrokeConfig, onKeystrokeChange,
}: CursorMenuProps) {
    const t = useTranslations("cursorMenu");
    const toggleRow = (label: string, icon: string, checked: boolean, change: (value: boolean) => void) => (
        <label className="flex items-center justify-between rounded-xl border border-white/10 bg-white/3 px-3 py-2.5 cursor-pointer">
            <span className="flex items-center gap-2.5 text-sm text-neutral-200">
                <Icon icon={icon} className="size-4 text-neutral-400" />
                {label}
            </span>
            <Toggle checked={checked} onChange={change} />
        </label>
    );

    if (!cursorAvailable && !keystrokeAvailable) {
        return (
            <div className="p-4 flex flex-col gap-5 text-sm">
                <div className="flex items-center gap-2 text-white font-medium">
                    <Icon icon="solar:cursor-bold-duotone" width="20" />
                    <span>{t("title")}</span>
                </div>
                <div className="flex flex-col items-center gap-3 text-neutral-400 bg-[#09090B] border border-dashed border-white/10 squircle-element p-8 text-center" role="status">
                    <Icon icon="solar:cursor-square-broken" className="size-8 text-neutral-500" />
                    <p className="text-sm font-medium">{t("unavailable.title")}</p>
                    <p className="text-xs text-neutral-500 max-w-52">{t("unavailable.description")}</p>
                </div>
            </div>
        );
    }

    return (
        <div className="p-4 flex flex-col gap-5 text-sm">
            <div className="flex items-center gap-2 text-white font-medium">
                <Icon icon="solar:cursor-bold-duotone" width="20" />
                <span>{t("title")}</span>
            </div>
            {cursorAvailable && (
                <section className="flex flex-col gap-4">
                    <h3 className="text-[11px] uppercase tracking-widest text-white/55 font-bold">{t("cursorSection")}</h3>
                    {toggleRow(t("visible"), "solar:eye-bold", config.enabled, (enabled) => onChange({ enabled }))}
                    <div className={`${config.enabled ? "" : "opacity-45 pointer-events-none"} flex flex-col gap-4`}>
                        <SliderControl label={t("size")} value={config.size} min={50} max={220} suffix="%" onChange={(size) => onChange({ size })} />
                        <SliderControl label={t("smoothing")} value={config.smoothing} min={0} max={100} suffix="%" onChange={(smoothing) => onChange({ smoothing })} />
                        {toggleRow(t("clickEffect"), "solar:mouse-minimalistic-bold", config.clickEffect, (clickEffect) => onChange({ clickEffect }))}
                        {toggleRow(t("hideWhenIdle"), "solar:clock-circle-bold", config.hideWhenIdle, (hideWhenIdle) => onChange({ hideWhenIdle }))}
                        {config.hideWhenIdle && (
                            <SliderControl label={t("idleTimeout")} value={config.idleTimeout} min={0.5} max={10} step={0.5} suffix="s" onChange={(idleTimeout) => onChange({ idleTimeout })} />
                        )}
                    </div>
                </section>
            )}
            {keystrokeAvailable && (
                <section className="flex flex-col gap-4 border-t border-white/10 pt-5">
                    <h3 className="text-[11px] uppercase tracking-widest text-white/55 font-bold">{t("keystrokeSection")}</h3>
                    {toggleRow(t("showKeystrokes"), "solar:keyboard-bold", keystrokeConfig.enabled, (enabled) => onKeystrokeChange({ enabled }))}
                    <div className={`${keystrokeConfig.enabled ? "" : "opacity-45 pointer-events-none"} flex flex-col gap-4`}>
                        <div className="grid grid-cols-2 gap-2">
                            {(["top", "bottom"] as KeystrokePosition[]).map((position) => (
                                <button
                                    key={position}
                                    onClick={() => onKeystrokeChange({ position })}
                                    className={`rounded-lg border px-3 py-2 text-xs transition-colors ${keystrokeConfig.position === position ? "border-[#00A3FF] bg-[#00A3FF]/10 text-white" : "border-white/10 bg-white/3 text-white/55 hover:bg-white/7"}`}
                                    aria-pressed={keystrokeConfig.position === position}
                                >
                                    {t(`positions.${position}`)}
                                </button>
                            ))}
                        </div>
                        <SliderControl label={t("keystrokeSize")} value={keystrokeConfig.size} min={60} max={180} suffix="%" onChange={(size) => onKeystrokeChange({ size })} />
                        <SliderControl label={t("linger")} value={keystrokeConfig.linger} min={0.5} max={4} step={0.1} suffix="s" onChange={(linger) => onKeystrokeChange({ linger })} />
                        <SliderControl label={t("backgroundOpacity")} value={keystrokeConfig.backgroundOpacity} min={20} max={100} suffix="%" onChange={(backgroundOpacity) => onKeystrokeChange({ backgroundOpacity })} />
                    </div>
                </section>
            )}
        </div>
    );
}
