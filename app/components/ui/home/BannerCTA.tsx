"use client";

import { useMemo, useState } from "react";

export default function BannerCTA() {
    const [spotlight, setSpotlight] = useState({ x: 50, y: 50 });
    const [isHovered, setIsHovered] = useState(false);

    // Patrón binario en SVG data URI
    const binaryPattern = useMemo(
        () =>
            `data:image/svg+xml,%3Csvg width='40' height='40' viewBox='0 0 40 40' xmlns='http://www.w3.org/2000/svg'%3E%3Cg fill='rgba(15,23,42,0.12)' font-family='monospace' font-size='10' font-weight='700' letter-spacing='1'%3E%3Ctext x='0' y='10'%3E011010%3C/text%3E%3Ctext x='0' y='20'%3E100101%3C/text%3E%3Ctext x='0' y='30'%3E111000%3C/text%3E%3Ctext x='0' y='40'%3E000111%3C/text%3E%3C/g%3E%3C/svg%3E`,
        []
    );

    const handleMove = (e: React.MouseEvent<HTMLElement>) => {
        const rect = e.currentTarget.getBoundingClientRect();
        const x = ((e.clientX - rect.left) / rect.width) * 100;
        const y = ((e.clientY - rect.top) / rect.height) * 100;
        setSpotlight({ x, y });
    };

    return (
        <section
            onMouseEnter={() => setIsHovered(true)}
            onMouseLeave={() => setIsHovered(false)}
            onMouseMove={handleMove}
            className="relative min-h-[20vh] w-full overflow-hidden border-t border-black/[0.06] bg-white py-24 sm:min-h-[52vh] sm:py-32"
        >
            <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(37,99,235,0.10)_0%,transparent_68%)]"
            />

            <div
                aria-hidden="true"
                className="
                        hidden sm:absolute
                        sm:inset-0
                        sm:pointer-events-none
                        sm:bg-[radial-gradient(circle_at_center,transparent_35%,rgba(15,23,42,0.04)_100%)]
                    "
            />

            <div aria-hidden="true" className="pointer-events-none absolute inset-0 opacity-35">
                <div
                    className="absolute inset-0"
                    style={{
                        backgroundImage: `
              linear-gradient(rgba(15,23,42,0.035) 1px, transparent 1px),
              linear-gradient(90deg, rgba(15,23,42,0.035) 1px, transparent 1px)
            `,
                        backgroundSize: "72px 72px",
                        maskImage: "radial-gradient(circle at center, black 0%, black 55%, transparent 100%)",
                        WebkitMaskImage: "radial-gradient(circle at center, black 0%, black 55%, transparent 100%)",
                    }}
                />
                <div
                    className="absolute inset-0 blur-2xl opacity-50"
                    style={{
                        backgroundImage: `
              linear-gradient(rgba(255,255,255,0.03) 1px, transparent 1px),
              linear-gradient(90deg, rgba(255,255,255,0.03) 1px, transparent 1px)
            `,
                        backgroundSize: "72px 72px",
                    }}
                />
            </div>

            <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 transition-opacity duration-300"
                style={{
                    opacity: isHovered ? 1 : 0,
                    background: `radial-gradient(circle at ${spotlight.x}% ${spotlight.y}%, rgba(37,99,235,0.10) 0%, rgba(37,99,235,0.04) 24%, transparent 58%)`,
                }}
            />

            <div className="absolute inset-0 flex items-center justify-center pointer-events-none select-none px-6">
                <div
                    className="relative flex w-full max-w-[1500px] items-center justify-center text-[clamp(5rem,18vw,17rem)] font-semibold leading-none tracking-[-0.07em] text-transparent opacity-70 bg-clip-text"
                    style={{
                        backgroundImage: `url("${binaryPattern}")`,
                        backgroundSize: "40px 40px",
                        filter: isHovered ? "brightness(1.2) contrast(1.05)" : "brightness(0.95) contrast(1)",
                    }}
                >Recorder</div>

                <div
                    className="absolute inset-0 mx-auto max-w-[1500px] blur-3xl transition-opacity duration-300"
                    style={{
                        opacity: isHovered ? 0.8 : 0.25,
                        background: `radial-gradient(circle at ${spotlight.x}% ${spotlight.y}%, rgba(37,99,235,0.12) 0%, rgba(37,99,235,0.05) 24%, transparent 60%)`,
                    }}
                />
            </div>

            <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 bottom-0 hidden h-[180px] bg-[linear-gradient(to_bottom,transparent,rgba(255,255,255,0.65),#fff)] sm:block"
            />
        </section>
    );
}
