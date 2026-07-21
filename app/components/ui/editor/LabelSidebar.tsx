interface LabelSidebarProps {
    audioTracksCount?: number;
    hasCaptionTrack?: boolean;
}

export default function LabelSidebar({ audioTracksCount = 0, hasCaptionTrack = false }: LabelSidebarProps) {
    return (
        <div className="absolute left-0 top-0 bottom-0 w-14 shrink-0 border-r border-black/[0.06] flex flex-col bg-[#f8f9fb] z-30">
            <div className="h-5.5 border-b border-black/[0.06]" />

            <div className="h-[55px] shrink-0 flex items-center px-3">
                <span className="text-[9px] uppercase font-semibold tracking-wider text-zinc-500">Video</span>
            </div>

            <div className="h-[55px] shrink-0 flex items-center px-3 border-t border-black/[0.06]">
                <span className="text-[9px] uppercase font-semibold tracking-wider text-zinc-500">Zoom</span>
            </div>

            {hasCaptionTrack && (
                <div className="h-10 shrink-0 flex items-center px-3 border-t border-black/[0.06] bg-violet-500/[0.035]">
                    <span className="text-[9px] uppercase font-semibold tracking-wider text-violet-500/70">Text</span>
                </div>
            )}

            {audioTracksCount > 0 && (
                <div className="h-[55px] shrink-0 flex items-center px-3 border-t border-black/[0.06]">
                    <span className="text-[9px] uppercase font-semibold tracking-wider text-zinc-500">Audio</span>
                </div>
            )}
        </div>
    );
}
