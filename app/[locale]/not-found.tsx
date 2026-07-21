"use client";

import { useTranslations } from "next-intl";
import { Link } from "@/navigation";
import { RecorderBrand } from "@/components/ui/RecorderBrand";

export default function NotFound() {
  const t = useTranslations('notFound');
  
  return (
      <main className="relative flex min-h-dvh flex-col items-center justify-center overflow-hidden bg-[#f4f5f7] px-6 text-center text-slate-900">

        <h1 className="select-none bg-linear-to-b from-slate-300 to-slate-100 bg-clip-text text-8xl font-black tracking-tighter text-transparent opacity-0 animate-reveal [animation-delay:150ms] md:text-[12rem]">
          404
        </h1>

        <div className="-mt-8 space-y-3 animate-reveal opacity-0 [animation-delay:300ms] relative z-10">
          <div className="flex justify-center mb-4 opacity-50">
            <RecorderBrand />
          </div>

          <h2 className="text-2xl font-semibold tracking-[-0.035em] text-slate-950 md:text-4xl">
            {t('title')}
          </h2>
          <p className="mx-auto max-w-sm text-sm font-medium leading-relaxed text-slate-500 md:text-base">
            {t('description')}
          </p>
        </div>

        <Link
          href="/"
          className="mt-12 rounded-[13px] bg-blue-600 px-8 py-3.5 text-sm font-semibold text-white opacity-0 shadow-[0_12px_35px_rgba(37,99,235,0.25)] transition-all animate-reveal hover:-translate-y-0.5 hover:bg-blue-700 active:scale-[0.98]"
        >
          {t('backHome')}
        </Link>

        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(37,99,235,0.08)_0%,transparent_60%)]" />
      </main>
  );
}
