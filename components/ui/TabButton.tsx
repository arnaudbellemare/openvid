"use client";

interface TabButtonProps {
    label: string;
    isActive?: boolean;
    onClick?: () => void;
}

export function TabButton({ label, isActive, onClick }: TabButtonProps) {
    return (
        <button
            onClick={onClick}
            className={`flex-1 py-1.5 rounded-md transition ${
                isActive
                    ? "bg-white text-slate-950 shadow-sm ring-1 ring-black/[0.06]"
                    : "hover:text-slate-950 text-slate-500"
            }`}
        >
            {label}
        </button>
    );
}
