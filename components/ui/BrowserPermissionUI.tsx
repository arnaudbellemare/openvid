"use client";

import { Icon } from "@iconify/react";
import { useTranslations } from "next-intl";

function PermissionRow({ 
    icon, 
    title, 
    subtitle, 
    highlight 
}: { 
    icon: string; 
    title: string; 
    subtitle: string;
    highlight?: boolean;
}) {
    return (
        <div className={`flex items-center justify-between px-4 py-2 transition-colors ${highlight ? "bg-[#8AB4F8]/10" : "hover:bg-white/5"}`}>
            <div className="flex gap-3">
                <Icon icon={icon} className={`size-5 shrink-0 mt-0.5 ${highlight ? "text-[#8AB4F8]" : "text-neutral-400"}`} />
                <div className="flex flex-col">
                    <span className="text-[13px] text-neutral-200">{title}</span>
                    <span className="text-[11px] text-neutral-400 line-clamp-1">{subtitle}</span>
                </div>
            </div>
            
            <div className="relative shrink-0 flex items-center">
                {highlight && (
                    <div className="absolute inset-0 bg-[#8AB4F8] rounded-full animate-ping opacity-20" />
                )}
                <div className={`w-8 h-4 rounded-full relative transition-all ${highlight ? "bg-neutral-600 shadow-[0_0_8px_rgba(138,180,248,0.4)] border border-[#8AB4F8]/50" : "bg-[#8AB4F8]"}`}>
                    <div className={`absolute top-1/2 -translate-y-1/2 size-5 bg-[#1E1E20] border-2 rounded-full shadow transition-all ${highlight ? "left-0 border-neutral-500" : "right-0 border-[#8AB4F8]"}`} />
                </div>
            </div>
        </div>
    );
}

export function BrowserPermissionUI() {
    const t = useTranslations("browserPermission");
    return (
        <div className="w-85 flex flex-col border border-white/10 rounded-xl shadow-2xl overflow-hidden font-sans select-none">
            
            <div className="bg-white px-3 py-2 flex items-center gap-2 border-b border-[#8AB4F8]/20">
                <Icon icon="solar:info-circle-bold" className="size-4 text-gray-600 shrink-0" />
                <span className="text-[12px] font-medium text-gray-600 leading-none mt-0.5">
                    {t("instruction")}
                </span>
            </div>

            <div className="flex items-center gap-3 px-3 py-1.5 bg-[#252529] border-b border-white/5 text-[13px]">
                <div className="relative cursor-pointer group">
                    <div className="absolute inset-0 bg-[#8AB4F8] rounded-xl animate-ping opacity-20"></div>
                    <div className="relative flex items-center justify-center p-1.5 rounded-sm bg-[#8AB4F8]/20 border border-[#8AB4F8]/30">
                        <Icon icon="mdi:tune-variant" className="size-3.75 text-[#8AB4F8]" />
                    </div>
                </div>
                <span className="text-[#E3E3E3] font-medium tracking-wide">
                    recorder.local
                </span>
            </div>

            <div className="flex flex-col bg-[#1E1E20] text-neutral-200">
                <div className="flex items-center justify-between px-4 py-3 border-b border-white/5">
                    <span className="font-medium text-[15px]">recorder.local</span>
                    <Icon icon="ic:round-close" className="size-5 text-neutral-400 cursor-pointer" />
                </div>

                <div className="flex items-center justify-between px-4 py-2 hover:bg-white/5 cursor-pointer">
                    <div className="flex items-center gap-3">
                        <Icon icon="ic:outline-lock" className="size-5 text-neutral-400" />
                        <span className="text-[13px] font-medium">{t("secure")}</span>
                    </div>
                    <Icon icon="ic:round-chevron-right" className="size-5 text-neutral-400" />
                </div>

                <div className="h-px bg-white/10 my-2 mx-4" />

                <div className="space-y-1">
                    <PermissionRow
                        icon="ic:outline-videocam"
                        title={t("camera")}
                        subtitle={t("blocked")}
                        highlight={true} 
                    />
                    <PermissionRow
                        icon="ic:outline-mic"
                        title={t("microphone")}
                        subtitle={t("inUse")}
                    />
                    <PermissionRow
                        icon="ic:outline-open-in-new"
                        title={t("popups")}
                        subtitle={t("allowed")}
                    />
                </div>
                
                <div className="h-2" />
            </div>
        </div>
    );
}
