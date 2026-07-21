"use client";

import { useState } from "react";
import { Icon } from "@iconify/react";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { useLocale, useTranslations } from "next-intl";
import Link from "next/link";
import { listRecordingShares, revokeRecordingShare } from "@/lib/recording-shares-client";
import type { PublishShareOptions, PublishShareProgress, RecordingShare, ShareExpirationDays } from "@/types/share.types";

interface ShareMenuProps {
    signedIn: boolean;
    canPublish: boolean;
    onPublish: (options: PublishShareOptions, onProgress: (progress: PublishShareProgress) => void) => Promise<RecordingShare>;
}

function formatBytes(value: number): string {
    if (value < 1024 * 1024) return `${Math.max(1, Math.round(value / 1024))} KB`;
    return `${(value / (1024 * 1024)).toFixed(value >= 100 * 1024 * 1024 ? 0 : 1)} MB`;
}

export function ShareMenu({ signedIn, canPublish, onPublish }: ShareMenuProps) {
    const t = useTranslations("shares");
    const locale = useLocale();
    const [title, setTitle] = useState("");
    const [expirationDays, setExpirationDays] = useState<ShareExpirationDays>(7);
    const [allowDownloads, setAllowDownloads] = useState(false);
    const [shares, setShares] = useState<RecordingShare[]>([]);
    const [loadingShares, setLoadingShares] = useState(false);
    const [progress, setProgress] = useState<PublishShareProgress | null>(null);
    const [status, setStatus] = useState<string | null>(null);

    const refreshShares = async () => {
        if (!signedIn) return;
        setLoadingShares(true);
        try { setShares(await listRecordingShares()); } catch { setStatus(t("loadError")); }
        finally { setLoadingShares(false); }
    };

    const handlePublish = async () => {
        if (!title.trim() || progress) return;
        setStatus(null);
        setProgress({ phase: "rendering", progress: 0 });
        try {
            const share = await onPublish({ title, expirationDays, allowDownloads }, setProgress);
            setShares((current) => [share, ...current.filter((item) => item.id !== share.id)]);
            setProgress({ phase: "complete", progress: 1 });
            setStatus(t("published", { title: share.title }));
            setTimeout(() => setProgress(null), 800);
        } catch (error) {
            setProgress(null);
            setStatus(error instanceof Error ? error.message : t("publishError"));
        }
    };

    const shareUrl = (share: RecordingShare) => `${window.location.origin}/${locale}/s/${share.id}`;
    const handleCopy = async (share: RecordingShare) => {
        await navigator.clipboard.writeText(shareUrl(share));
        setStatus(t("copied", { title: share.title }));
    };
    const handleRevoke = async (share: RecordingShare) => {
        try {
            await revokeRecordingShare(share.id);
            setShares((current) => current.map((item) => item.id === share.id ? { ...item, revokedAt: new Date().toISOString() } : item));
            setStatus(t("revoked", { title: share.title }));
        } catch { setStatus(t("revokeError")); }
    };

    return (
        <DropdownMenu.Root onOpenChange={(open) => { if (open) void refreshShares(); }}>
            <DropdownMenu.Trigger asChild>
                <button className="mr-2 flex h-8 items-center gap-1.5 rounded-[10px] bg-blue-600 px-3 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-blue-700" aria-label={t("button")}>
                    <Icon icon="solar:share-circle-linear" className="size-4" />
                    <span className="hidden xl:inline">{t("button")}</span>
                </button>
            </DropdownMenu.Trigger>
            <DropdownMenu.Portal>
                <DropdownMenu.Content align="end" sideOffset={7} className="z-9999 w-88 rounded-[16px] border border-black/[0.08] bg-white/96 p-2 text-slate-700 shadow-[0_20px_70px_rgba(15,23,42,0.18)] backdrop-blur-2xl">
                    <div className="px-2 pb-2 pt-1">
                        <h2 className="text-sm font-semibold text-slate-950">{t("title")}</h2>
                        <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500">{t("description")}</p>
                    </div>
                    {!signedIn ? (
                        <div className="rounded-[12px] border border-blue-100 bg-blue-50 p-4 text-center">
                            <p className="text-xs text-blue-800">{t("signInDescription")}</p>
                            <Link href="/login" className="mt-3 inline-flex rounded-[9px] bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700">{t("signIn")}</Link>
                        </div>
                    ) : (
                        <>
                            <div className="rounded-[12px] border border-black/[0.07] bg-slate-50 p-2.5">
                                <label className="block text-[10px] font-medium uppercase tracking-wider text-slate-400" htmlFor="share-title">{t("name")}</label>
                                <input id="share-title" value={title} maxLength={120} onChange={(event) => setTitle(event.target.value)} onKeyDown={(event) => event.stopPropagation()} placeholder={t("placeholder")} className="mt-1.5 w-full rounded-[9px] border border-black/[0.08] bg-white px-2.5 py-2 text-xs text-slate-900 outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100" />
                                <div className="mt-2 grid grid-cols-2 gap-2">
                                    <label className="text-[10px] text-slate-500"><span className="mb-1 block">{t("expiration")}</span><select value={expirationDays ?? "never"} onChange={(event) => setExpirationDays(event.target.value === "never" ? null : Number(event.target.value) as ShareExpirationDays)} disabled={progress !== null} className="w-full rounded-[9px] border border-black/[0.08] bg-white px-2 py-2 text-xs"><option value="1">{t("oneDay")}</option><option value="7">{t("sevenDays")}</option><option value="30">{t("thirtyDays")}</option><option value="never">{t("never")}</option></select></label>
                                    <label className="flex items-end gap-2 rounded-[9px] border border-black/[0.07] bg-white px-2 py-2 text-[10px] text-slate-600"><input type="checkbox" checked={allowDownloads} onChange={(event) => setAllowDownloads(event.target.checked)} disabled={progress !== null} className="size-4 accent-blue-600" />{t("downloads")}</label>
                                </div>
                                {progress && <div className="mt-2" role="status"><div className="mb-1 flex justify-between text-[10px] text-slate-500"><span>{t(`phases.${progress.phase}`)}</span><span>{Math.round(progress.progress * 100)}%</span></div><div className="h-1.5 overflow-hidden rounded-full bg-slate-200"><div className="h-full rounded-full bg-blue-600 transition-[width]" style={{ width: `${Math.max(3, progress.progress * 100)}%` }} /></div></div>}
                                <button type="button" onClick={handlePublish} disabled={!canPublish || !title.trim() || progress !== null} className="mt-2.5 flex w-full items-center justify-center gap-2 rounded-[10px] bg-blue-600 px-3 py-2.5 text-xs font-semibold text-white shadow-sm hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-40"><Icon icon="solar:cloud-upload-linear" />{t("publish")}</button>
                            </div>
                            <div className="mt-2 max-h-56 space-y-1 overflow-y-auto">
                                {loadingShares ? <div className="p-4 text-center text-xs text-slate-400">{t("loading")}</div> : shares.length === 0 ? <div className="rounded-[10px] border border-dashed border-black/[0.10] p-5 text-center text-xs text-slate-400">{t("empty")}</div> : shares.map((share) => {
                                    const inactive = Boolean(share.revokedAt) || Boolean(share.expiresAt && Date.parse(share.expiresAt) <= Date.now());
                                    return <div key={share.id} className="flex items-center gap-2 rounded-[10px] px-2 py-2 hover:bg-slate-50"><div className="min-w-0 flex-1"><p className="truncate text-xs font-medium text-slate-800">{share.title}</p><p className="text-[10px] text-slate-400">{inactive ? t("inactive") : `${formatBytes(share.fileSize)} · ${share.expiresAt ? t("expires", { date: new Date(share.expiresAt).toLocaleDateString() }) : t("noExpiry")}`}</p></div>{!inactive && <button type="button" onClick={() => void handleCopy(share)} className="rounded-md p-1.5 text-slate-400 hover:bg-white hover:text-blue-600" aria-label={t("copy", { title: share.title })}><Icon icon="solar:link-linear" /></button>} {!share.revokedAt && <button type="button" onClick={() => void handleRevoke(share)} className="rounded-md p-1.5 text-slate-400 hover:bg-white hover:text-red-600" aria-label={t("revoke", { title: share.title })}><Icon icon="solar:close-circle-linear" /></button>}</div>;
                                })}
                            </div>
                        </>
                    )}
                    {status && <p className="mt-2 rounded-[9px] bg-blue-50 px-2.5 py-2 text-[11px] text-blue-700" role="status">{status}</p>}
                    <p className="mt-2 px-2 text-[10px] leading-relaxed text-slate-400">{t("privacy")}</p>
                </DropdownMenu.Content>
            </DropdownMenu.Portal>
        </DropdownMenu.Root>
    );
}
