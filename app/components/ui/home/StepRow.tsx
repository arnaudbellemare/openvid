"use client";
import { ReactNode } from "react";

interface StepRowProps {
    number: number;
    title: string;
    description: ReactNode;
    visual: ReactNode;
    actionButton?: ReactNode;
    isReversed: boolean;
}

export default function StepRow({
    number,
    title,
    description,
    visual,
    actionButton,
    isReversed
}: StepRowProps) {
    return (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-16 lg:gap-24 items-center">

            <div className={`order-1 ${isReversed ? "lg:order-2" : "lg:order-1"}`}>
                <div className="mb-6 flex items-center gap-5">
                    <span className="group relative flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-[15px] border border-black/[0.07] bg-white text-lg font-semibold text-slate-900 shadow-[0_1px_2px_rgba(15,23,42,0.05),0_12px_30px_rgba(15,23,42,0.08)]">

                        <div
                            className="absolute inset-0 opacity-40 transition-opacity group-hover:opacity-60"
                            style={{
                                backgroundImage: `repeating-linear-gradient(45deg, rgba(37,99,235,0.12) 0px, rgba(37,99,235,0.12) 1px, transparent 1px, transparent 10px)`,
                                maskImage: 'radial-gradient(circle, black 40%, transparent 100%)',
                                WebkitMaskImage: 'radial-gradient(circle, black 40%, transparent 100%)'
                            }}
                        />

                        <div className="absolute inset-0 rounded-full bg-linear-to-tr from-white/5 to-transparent pointer-events-none" />

                        <span className="relative z-10">{number}</span>
                    </span>

                    <h3 className="text-3xl font-semibold tracking-[-0.035em] text-slate-950 md:text-4xl">
                        {title}
                    </h3>
                </div>
                <div className="mb-10 max-w-xl text-lg leading-relaxed text-slate-500">
                    {description}
                </div>
                {actionButton && <div>{actionButton}</div>}
            </div>

            <div className={`order-2 ${isReversed ? "lg:order-1" : "lg:order-2"}`}>
                {visual}
            </div>

        </div>
    );
}
