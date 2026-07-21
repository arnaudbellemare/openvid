import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { cache } from "react";
import { RecorderBrand } from "@/components/ui/RecorderBrand";
import { createAdminClient } from "@/utils/supabase/admin";
import { isUuid, SHARE_BUCKET } from "@/lib/recording-shares";

export const dynamic = "force-dynamic";

const loadPublicShare = cache(async (id: string) => {
    if (!isUuid(id)) return null;
    try {
        const admin = createAdminClient();
        const { data } = await admin.from("recording_shares")
            .select("id,title,storage_path,created_at,expires_at,revoked_at,allow_downloads")
            .eq("id", id)
            .single();
        if (!data || data.revoked_at || (data.expires_at && Date.parse(data.expires_at) <= Date.now())) return null;
        const { data: signed, error } = await admin.storage.from(SHARE_BUCKET).createSignedUrl(data.storage_path, 60 * 60);
        if (error || !signed?.signedUrl) return null;
        let downloadUrl: string | null = null;
        if (data.allow_downloads) {
            const fileName = `${data.title.replace(/[^a-z0-9._-]+/gi, "-").replace(/^-+|-+$/g, "") || "recording"}.mp4`;
            const { data: download } = await admin.storage.from(SHARE_BUCKET)
                .createSignedUrl(data.storage_path, 60 * 60, { download: fileName });
            downloadUrl = download?.signedUrl ?? null;
        }
        return { ...data, signedUrl: signed.signedUrl, downloadUrl };
    } catch { return null; }
});

export async function generateMetadata({ params }: { params: Promise<{ id: string; locale: string }> }): Promise<Metadata> {
    const { id, locale } = await params;
    const share = await loadPublicShare(id);
    const t = await getTranslations({ locale, namespace: "shareViewer" });
    return { title: share ? share.title : t("unavailable"), robots: { index: false, follow: false } };
}

export default async function SharedRecordingPage({ params }: { params: Promise<{ id: string; locale: string }> }) {
    const { id, locale } = await params;
    const share = await loadPublicShare(id);
    if (!share) notFound();
    const t = await getTranslations("shareViewer");
    return (
        <main className="min-h-dvh bg-[#f4f5f7] px-4 py-5 text-slate-900 sm:px-8 sm:py-8">
            <div className="mx-auto max-w-6xl">
                <header className="mb-5 flex items-center justify-between"><RecorderBrand /><span className="rounded-full border border-black/[0.06] bg-white px-3 py-1 text-[11px] text-slate-500 shadow-sm">{t("privateLink")}</span></header>
                <section className="overflow-hidden rounded-[28px] border border-black/[0.07] bg-white p-2 shadow-[0_2px_5px_rgba(15,23,42,0.05),0_30px_90px_rgba(15,23,42,0.12)] sm:p-3">
                    <video src={share.signedUrl} controls playsInline preload="metadata" className="aspect-video w-full rounded-[20px] bg-slate-950 object-contain" aria-label={share.title} />
                </section>
                <div className="mt-5 flex flex-col gap-3 px-1 sm:flex-row sm:items-center sm:justify-between">
                    <div><h1 className="text-xl font-semibold tracking-[-0.025em] text-slate-950">{share.title}</h1><p className="mt-1 text-xs text-slate-500">{t("published", { date: new Intl.DateTimeFormat(locale).format(new Date(share.created_at)) })}</p></div>
                    {share.downloadUrl && <a href={share.downloadUrl} className="inline-flex items-center justify-center rounded-[11px] border border-black/[0.08] bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 shadow-sm hover:bg-slate-50">{t("download")}</a>}
                </div>
                <p className="mx-auto mt-12 max-w-xl text-center text-[11px] leading-relaxed text-slate-400">{t("notice")}</p>
            </div>
        </main>
    );
}
