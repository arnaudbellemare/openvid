"use client";

import { Icon } from "@iconify/react";
import { ReactNode, forwardRef, useState, useRef } from "react";
import {
    Popover,
    PopoverTrigger,
    PopoverContent,
} from "@/components/ui/popover";

interface PopoverConfig {
    title: string;
    description: string;
    videoSrc?: string;
}

interface SidebarToolProps {
    icon: string | ReactNode;
    label?: string;
    isActive?: boolean;
    onClick?: () => void;
    badge?: string;
    badgeStyle?: "default" | "premium";
    badgeCount?: number;
    disabled?: boolean;
    popover?: PopoverConfig;
}

export const SidebarTool = forwardRef<HTMLButtonElement, SidebarToolProps>(
    ({ icon, label, isActive, onClick, badge, badgeStyle, badgeCount, disabled, popover }, ref) => {
        const [isOpen, setIsOpen] = useState(false);
        const timeoutRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

        const handleMouseEnter = () => {
            if (disabled) return;
            clearTimeout(timeoutRef.current);
            timeoutRef.current = setTimeout(() => {
                setIsOpen(true);
            }, 700);
        };

        const handleMouseLeave = () => {
            clearTimeout(timeoutRef.current);
            timeoutRef.current = setTimeout(() => {
                setIsOpen(false);
            }, 150);
        };

        const ToolButton = (
            <button
                ref={ref}
                onClick={disabled ? undefined : onClick}
                disabled={disabled}
                className={`relative flex flex-col items-center gap-1.5 transition-all duration-200 w-full ${disabled ? "opacity-40 cursor-not-allowed" : "cursor-pointer"
                    } ${isActive ? "text-blue-700" : "text-slate-500 hover:text-slate-950"}`}
            >
                {badgeCount !== undefined && badgeCount > 0 && (
                    <div className="absolute -top-1 right-1 z-10 pointer-events-none animate-in zoom-in-50 duration-200">
                        <div className="min-w-4 h-4 px-1 flex items-center justify-center bg-emerald-500 rounded-full border border-emerald-400 shadow-lg animate-badge-blink">
                            <span className="text-[9px] font-bold text-white leading-none">
                                {badgeCount > 9 ? "9+" : badgeCount}
                            </span>
                        </div>
                    </div>
                )}
                {badge && (
                    <div
                        className={`absolute -top-1 -right-0.5 z-10 pointer-events-none select-none flex items-center justify-center min-w-[42px] ${badgeStyle === "premium"
                            ? "px-1.5 py-[3px] rounded-full border border-blue-200 bg-blue-50 shadow-sm"
                            : "px-1.5 py-0.5 rounded-full border border-slate-200 bg-slate-100 shadow-sm"
                            }`}
                    >
                        <span
                            className={`block font-bold uppercase leading-none text-center ${badgeStyle === "premium"
                                ? "text-[8px] text-blue-700 tracking-[0.12em] pl-[0.12em]"
                                : "text-[8px] text-slate-600 tracking-[0.12em] pl-[0.12em]"
                                }`}
                        >
                            {badge}
                        </span>
                    </div>
                )}
                <span
                    className={`flex items-center justify-center p-2.5 rounded-[13px] transition-all duration-150 relative ${!disabled && isActive ? "" : "hover:bg-black/[0.045]"
                        } `}
                    style={
                        isActive && !disabled
                            ? {
                                background: "rgba(37, 99, 235, 0.10)",
                                boxShadow: "inset 0 0 0 1px rgba(37, 99, 235, 0.12)",
                            }
                            : {}
                    }
                >
                    <div
                        className={`transition-transform duration-300 ${isActive && !disabled ? "scale-110" : !disabled ? "hover:scale-105" : ""
                            }`}
                    >
                        {typeof icon === "string" ? (
                            <Icon icon={icon} width="20" aria-hidden="true" />
                        ) : (
                            <div className="w-5 h-5 flex items-center justify-center">{icon}</div>
                        )}
                    </div>
                </span>
                {label && (
                    <span
                        className={`text-xs font-medium whitespace-nowrap overflow-hidden text-ellipsis max-w-full ${disabled ? "cursor-not-allowed" : "cursor-pointer"
                            }`}
                    >
                        {label}
                    </span>
                )}
            </button>
        );

        if (!popover || disabled) {
            return ToolButton;
        }

        return (
            <Popover open={isOpen} onOpenChange={setIsOpen}>
                <PopoverTrigger asChild>
                    <div
                        onMouseEnter={handleMouseEnter}
                        onMouseLeave={handleMouseLeave}
                        onClick={(e) => e.preventDefault()}
                        className="w-full flex justify-center"
                    >
                        {ToolButton}
                    </div>
                </PopoverTrigger>
                <PopoverContent
                    side="right"
                    sideOffset={16}
                    className="w-85 p-0 bg-white/95 text-slate-900 border border-black/[0.08] rounded-2xl shadow-[0_24px_80px_rgba(15,23,42,0.18)] backdrop-blur-2xl overflow-hidden group/popover"
                >
                    <div className="relative w-full aspect-3/4 flex flex-col justify-end overflow-hidden bg-slate-100">
                        <div className="absolute inset-0 z-0">
                            <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_30%,rgba(59,130,246,0.20)_0%,transparent_65%)]" />
                            <div className="absolute inset-0 bg-[radial-gradient(circle_at_70%_70%,rgba(139,92,246,0.12)_0%,transparent_60%)]" />
                        </div>
                        {isOpen && (
                            <video
                                src={popover.videoSrc}
                                poster="/images/pages/thumbnail-popover.avif"
                                autoPlay
                                loop
                                muted
                                playsInline
                                className="absolute inset-0 w-full h-full object-cover mask-b-to-20% mask-b-from-80% z-10"
                                aria-hidden="true"
                            />
                        )}
                        <div className="absolute inset-0 z-20 bg-linear-to-t from-white via-white/55 to-transparent pointer-events-none" />
                        <div className="relative z-30 p-5">
                            <h3 className="text-sm font-semibold text-slate-950 mb-1">
                                {popover.title}
                            </h3>
                            <p className="text-[11px] text-slate-500 leading-relaxed">
                                {popover.description}
                            </p>
                        </div>
                    </div>
                </PopoverContent>
            </Popover>
        );
    }
);

SidebarTool.displayName = "SidebarTool";
