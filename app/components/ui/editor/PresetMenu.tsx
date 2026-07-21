"use client";

import { useRef, useState } from "react";
import { Icon } from "@iconify/react";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { useLocale, useTranslations } from "next-intl";
import {
    MAX_PRESET_FILE_SIZE,
    loadEditorPresets,
    parseEditorPreset,
    removeEditorPreset,
    serializeEditorPreset,
    storeEditorPreset,
} from "@/lib/editor-presets";
import type { EditorPreset } from "@/types/preset.types";

interface PresetMenuProps {
    onCreate: (name: string) => EditorPreset;
    onApply: (preset: EditorPreset) => void;
}

function safeFileName(value: string): string {
    const slug = value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);
    return slug || "recorder-preset";
}

export function PresetMenu({ onCreate, onApply }: PresetMenuProps) {
    const t = useTranslations("presets");
    const locale = useLocale();
    const [presets, setPresets] = useState<EditorPreset[]>(loadEditorPresets);
    const [name, setName] = useState("");
    const [status, setStatus] = useState<string | null>(null);
    const inputRef = useRef<HTMLInputElement>(null);

    const handleSave = () => {
        try {
            const preset = onCreate(name);
            setPresets(storeEditorPreset(preset));
            setName("");
            setStatus(t("saved", { name: preset.name }));
        } catch {
            setStatus(t("nameRequired"));
        }
    };

    const handleImport = async (event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        event.target.value = "";
        if (!file) return;
        if (file.size > MAX_PRESET_FILE_SIZE) {
            setStatus(t("tooLarge"));
            return;
        }
        try {
            const preset = parseEditorPreset(await file.text());
            setPresets(storeEditorPreset(preset));
            setStatus(t("imported", { name: preset.name }));
        } catch {
            setStatus(t("invalid"));
        }
    };

    const handleExport = (preset: EditorPreset) => {
        const url = URL.createObjectURL(new Blob([serializeEditorPreset(preset)], { type: "application/json" }));
        const anchor = document.createElement("a");
        anchor.href = url;
        anchor.download = `${safeFileName(preset.name)}.recorder-preset.json`;
        anchor.click();
        URL.revokeObjectURL(url);
        setStatus(t("exported", { name: preset.name }));
    };

    const handleDelete = (preset: EditorPreset) => {
        setPresets(removeEditorPreset(preset.id));
        setStatus(t("deleted", { name: preset.name }));
    };

    return (
        <DropdownMenu.Root onOpenChange={(open) => { if (open) setPresets(loadEditorPresets()); }}>
            <DropdownMenu.Trigger asChild>
                <button className="mr-2 flex h-8 items-center gap-1.5 rounded-[10px] border border-black/[0.08] bg-white px-2.5 text-xs font-medium text-slate-600 shadow-sm transition-colors hover:bg-slate-50 hover:text-slate-950" aria-label={t("button")}>
                    <Icon icon="solar:layers-minimalistic-linear" className="size-4" />
                    <span className="hidden xl:inline">{t("button")}</span>
                </button>
            </DropdownMenu.Trigger>
            <DropdownMenu.Portal>
                <DropdownMenu.Content align="end" sideOffset={7} className="z-9999 w-80 rounded-[16px] border border-black/[0.08] bg-white/96 p-2 text-slate-700 shadow-[0_20px_70px_rgba(15,23,42,0.18)] backdrop-blur-2xl">
                    <div className="px-2 pb-2 pt-1">
                        <h2 className="text-sm font-semibold text-slate-950">{t("title")}</h2>
                        <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500">{t("description")}</p>
                    </div>
                    <div className="rounded-[12px] border border-black/[0.07] bg-slate-50 p-2">
                        <label className="text-[10px] font-medium uppercase tracking-wider text-slate-400" htmlFor="preset-name">{t("name")}</label>
                        <div className="mt-1.5 flex gap-1.5">
                            <input id="preset-name" value={name} maxLength={80} onChange={(event) => setName(event.target.value)} onKeyDown={(event) => event.stopPropagation()} placeholder={t("placeholder")} className="min-w-0 flex-1 rounded-[9px] border border-black/[0.08] bg-white px-2.5 py-2 text-xs text-slate-900 outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100" />
                            <button type="button" onClick={handleSave} disabled={!name.trim()} className="rounded-[9px] bg-blue-600 px-3 text-xs font-semibold text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-40">{t("save")}</button>
                        </div>
                    </div>

                    <div className="my-2 flex gap-1.5">
                        <button type="button" onClick={() => inputRef.current?.click()} className="flex flex-1 items-center justify-center gap-1.5 rounded-[9px] border border-black/[0.08] bg-white px-2 py-2 text-xs hover:bg-slate-50"><Icon icon="solar:import-linear" />{t("import")}</button>
                        <input ref={inputRef} type="file" accept=".json,.recorder-preset.json,application/json" className="hidden" onChange={handleImport} />
                    </div>

                    <div className="max-h-64 space-y-1 overflow-y-auto pr-0.5">
                        {presets.length === 0 ? (
                            <div className="rounded-[10px] border border-dashed border-black/[0.10] px-4 py-6 text-center text-xs text-slate-400">{t("empty")}</div>
                        ) : presets.map((preset) => (
                            <div key={preset.id} className="group flex items-center gap-2 rounded-[10px] border border-transparent px-2 py-2 hover:border-black/[0.06] hover:bg-slate-50">
                                <button type="button" onClick={() => { onApply(preset); setStatus(t("applied", { name: preset.name })); }} className="min-w-0 flex-1 text-left">
                                    <span className="block truncate text-xs font-medium text-slate-800">{preset.name}</span>
                                    <span className="block text-[10px] text-slate-400">{new Intl.DateTimeFormat(locale).format(new Date(preset.createdAt))}</span>
                                </button>
                                <button type="button" onClick={() => handleExport(preset)} className="rounded-md p-1.5 text-slate-400 hover:bg-white hover:text-blue-600" aria-label={t("export", { name: preset.name })}><Icon icon="solar:download-minimalistic-linear" /></button>
                                <button type="button" onClick={() => handleDelete(preset)} className="rounded-md p-1.5 text-slate-400 hover:bg-white hover:text-red-600" aria-label={t("delete", { name: preset.name })}><Icon icon="solar:trash-bin-trash-linear" /></button>
                            </div>
                        ))}
                    </div>
                    {status && <p className="mt-2 rounded-[9px] bg-blue-50 px-2.5 py-2 text-[11px] text-blue-700" role="status">{status}</p>}
                    <p className="mt-2 px-2 text-[10px] leading-relaxed text-slate-400">{t("privacy")}</p>
                </DropdownMenu.Content>
            </DropdownMenu.Portal>
        </DropdownMenu.Root>
    );
}
