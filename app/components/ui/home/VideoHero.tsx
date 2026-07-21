"use client";

import { useTranslations } from "next-intl";

export default function VideoHero() {
  const t = useTranslations("demo");

  return (
    <section className="relative w-full overflow-visible flex justify-center animate-fade-in-up">
      
      <div className="pointer-events-none absolute top-0 left-1/2 -translate-x-1/2 w-screen min-w-[140vw] md:min-w-0 max-w-480 h-full -z-10 overflow-visible flex justify-center">
        
        <div 
          className="absolute inset-0 -top-28 bottom-64 w-full h-full blur-[120px] md:blur-[80px] transform-gpu"
          style={{ background: 'linear-gradient(rgba(255,255,255,0) 0%, rgba(96,165,250,0.18) 35%, rgba(255,255,255,0.8) 65%, rgba(167,139,250,0.14) 100%)' }}
        />
        
        <div 
          className="absolute inset-0 -top-28 bottom-64 w-full h-full blur-[120px] md:blur-[80px] transform-gpu"
          style={{ background: 'radial-gradient(circle at center, rgba(59,130,246,0.12), transparent 65%)' }}
        />
      </div>

      <div className="relative px-4 w-full">
        <div className="relative mx-auto max-w-7xl">
          <div className="relative mt-4 h-fit w-full md:mt-12">
            <div className="relative -mx-6 flex max-w-screen justify-center p-8 delay-[800ms] duration-1000 will-change-transform starting:translate-y-16 starting:opacity-0 starting:blur-xs">
              <div className="relative w-full max-w-[calc(100vw-48px)] lg:w-7xl lg:min-w-200 lg:aspect-video">
                <div aria-hidden="true" className="absolute -inset-6 squircle-element-xl blur-3xl -z-10 bg-linear-to-b from-blue-500/12 via-violet-500/8 to-transparent" />
                <div className="relative w-full h-full p-0 sm:p-3 squircle-element-2xl sm:border sm:border-white bg-white/70 sm:backdrop-blur-xl shadow-[0_2px_4px_rgba(15,23,42,0.06),0_30px_100px_rgba(51,65,85,0.18)]">
                  <div className="relative w-full h-full overflow-hidden squircle-element-xl border border-black/[0.08] bg-white">
                    <div className="absolute inset-x-0 top-0 h-px bg-linear-to-r from-transparent via-white to-transparent z-20" />
                    <video autoPlay loop muted playsInline preload="auto" poster="/images/pages/demo-hero-poster2.webp" aria-label={t("title")} className="block w-full h-full object-cover">
                      <source src="/images/pages/demo-hero2.mp4" type="video/mp4" />
                    </video>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

    </section>
  );
}
