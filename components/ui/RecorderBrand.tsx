import { cn } from "@/lib/utils";

export function RecorderBrand({ compact = false, className }: { compact?: boolean; className?: string }) {
    return (
        <span className={cn("inline-flex items-center gap-2.5 text-[#1d1d1f]", className)} aria-label="Recorder home">
            <span className="relative grid size-8 shrink-0 place-items-center rounded-[10px] border border-black/[0.08] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.08),0_8px_24px_rgba(15,23,42,0.08)]" aria-hidden="true">
                <span className="size-3.5 rounded-[5px] bg-[#2563eb] shadow-[inset_0_1px_0_rgba(255,255,255,0.35)]" />
                <span className="absolute right-1.5 top-1.5 size-1.5 rounded-full bg-[#ff5f57] ring-2 ring-white" />
            </span>
            {!compact && <span className="text-[15px] font-semibold tracking-[-0.025em]">Recorder</span>}
        </span>
    );
}
