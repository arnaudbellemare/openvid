"use client";
import React from 'react';
import { Icon } from "@iconify/react";
import { useTranslations } from 'next-intl';

export default function DonationCard() {
  const t = useTranslations('donation');

  return (
    <a 
      href="/donate" 
      target="_blank" 
      rel="noopener noreferrer"
      className="group relative flex w-full items-center justify-between overflow-hidden rounded-[24px] border border-black/[0.07] bg-white p-8 shadow-[0_1px_2px_rgba(15,23,42,0.05),0_18px_50px_rgba(15,23,42,0.08)] transition-all hover:-translate-y-0.5 hover:border-black/[0.12] hover:shadow-[0_2px_4px_rgba(15,23,42,0.06),0_24px_60px_rgba(15,23,42,0.11)] active:scale-[0.99]"
      aria-label={t('title')}
    >
      <div className="absolute -right-20 -top-20 h-64 w-64 rounded-full bg-blue-500/15 blur-[80px] pointer-events-none transition-opacity group-hover:opacity-100 opacity-50" />
      
      <div className="relative z-10 flex items-center gap-6">
        <div className="flex size-14 shrink-0 items-center justify-center rounded-[17px] border border-black/[0.06] bg-slate-50 text-slate-800 transition-colors group-hover:bg-blue-50 group-hover:text-blue-600">
          <Icon icon="carbon:cafe" width="28" height="28" aria-hidden="true" />
        </div>
        
        <div className="flex flex-col">
          <h4 className="text-xl font-semibold tracking-tight text-slate-950">
            {t('title')}
          </h4>
          <p className="text-sm text-slate-500 transition-colors group-hover:text-slate-700">
            {t('description')}
          </p>
        </div>
      </div>

      <div className="relative z-10 flex items-center gap-4 text-slate-400 transition-all group-hover:text-blue-600">
        <Icon 
          icon="carbon:arrow-right" 
          width="24" 
          height="24" 
          className="transform group-hover:translate-x-1 transition-transform" 
          aria-hidden="true"
        />
      </div>
    </a>
  );
}
