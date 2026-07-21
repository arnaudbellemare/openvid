"use client";

import { Icon } from "@iconify/react";
import { Link } from "@/navigation";
import { useTranslations } from "next-intl";
import { RecorderBrand } from "@/components/ui/RecorderBrand";

export default function Footer() {
  const t = useTranslations('footer');
  const currentYear = new Date().getFullYear();
  
  return (
    <footer className="border-t border-black/[0.06] bg-[#f7f8fa] text-slate-700 pt-16 pb-8" role="contentinfo">
      <div className="max-w-7xl mx-auto px-6 flex flex-col md:flex-row justify-between gap-12 mb-16">
        <div className="w-full md:w-1/3">
          <div className="flex items-center gap-2 mb-4">
            <Link href="/" className="group" aria-label="Recorder - Go to home">
              <RecorderBrand />
            </Link>
          </div>
          <p className="text-neutral-500 text-sm leading-relaxed">
            {t.rich('description', {
              recording: (chunks) => <span className="text-neutral-400 font-bold">{chunks}</span>,
              editing: (chunks) => <span className="text-neutral-400 font-bold">{chunks}</span>
            })}
          </p>
        </div>

        <div className="flex gap-12 md:gap-24">
          <nav aria-label={t('product')}>
            <h4 className="text-slate-950 font-medium text-sm mb-4">{t('product')}</h4>
            <ul className="space-y-3 text-sm text-neutral-500">
              <li><a href="#docs" className="hover:text-slate-950 transition-colors">{t('docs')}</a></li>
              <li><Link href="/editor" className="hover:text-slate-950 transition-colors">{t('editor')}</Link></li>
              <li><a href="/donate" target="_blank" className="hover:text-slate-950 transition-colors">{t('donate')}</a></li>
            </ul>
          </nav>
          <nav aria-label={t('contact')}>
            <h4 className="text-slate-950 font-medium text-sm mb-4">{t('contact')}</h4>
            <ul className="space-y-3 text-sm text-neutral-500">
              <li><a href="https://mail.google.com/mail/?view=cm&fs=1&to=oliverachavezcristian@gmail.com" target="_blank" className="hover:text-slate-950 transition-colors">{t('email')}</a></li>
            </ul>
          </nav>
          <nav aria-label={t('legal')}>
            <h4 className="text-slate-950 font-medium text-sm mb-4">{t('legal')}</h4>
            <ul className="space-y-3 text-sm text-neutral-500">
              <li><Link href="/privacy" className="hover:text-slate-950 transition-colors">{t('privacy')}</Link></li>
              <li><Link href="/terms" className="hover:text-slate-950 transition-colors">{t('terms')}</Link></li>
            </ul>
          </nav>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-6 pt-8 border-t border-black/[0.06] flex flex-col md:flex-row justify-between items-center gap-4">
        <span className="text-xs text-neutral-600">© {currentYear} Recorder · {t('rights')}</span>
        <div className="flex gap-4 text-slate-500" aria-label="Project links">
          <a href="https://github.com/CristianOlivera1/openvid" className="hover:text-slate-950 transition-colors" aria-label="Upstream source on GitHub" target="_blank" rel="noopener noreferrer"><Icon icon="mingcute:github-line" width="18" aria-hidden="true" /></a>
        </div>
      </div>
    </footer>
  );
}
