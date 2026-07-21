"use client";

import { useState } from "react";
import { createClient } from "@/utils/supabase/client";
import { Button } from "@/components/ui/button";
import { Icon } from "@iconify/react";
import { Link } from "@/navigation";
import { useTranslations } from "next-intl";
import { RecorderBrand } from "@/components/ui/RecorderBrand";

type OAuthProvider = "google" | "github" | "twitch";

interface ProviderConfig {
  name: string;
  icon: string;
  provider: OAuthProvider;
  bgClass: string;
  iconColor?: string;
}

const providers: ProviderConfig[] = [
  {
    name: "Google",
    icon: "material-icon-theme:google",
    provider: "google",
    bgClass: "border-black/[0.08] bg-white hover:bg-slate-50",
  },
  {
    name: "GitHub",
    icon: "mdi:github",
    provider: "github",
    bgClass: "border-black/[0.08] bg-white hover:bg-slate-50",
  },
  {
    name: "Twitch",
    icon: "mdi:twitch",
    provider: "twitch",
    bgClass: "border-black/[0.08] bg-white hover:bg-slate-50",
    iconColor: "text-[#9146FF]"
  },
];

export default function Login() {
  const t = useTranslations('login');
  const [loading, setLoading] = useState<OAuthProvider | null>(null);
  const [error, setError] = useState<string | null>(null);
  const supabase = createClient();

  const handleOAuthSignIn = async (provider: OAuthProvider) => {
    try {
      setLoading(provider);
      setError(null);
      if (!supabase) throw new Error(t("errors.unavailable"));

      const redirectUrl = `${window.location.origin}/auth/callback`;

      const { error: signInError } = await supabase.auth.signInWithOAuth({
        provider,
        options: {
          redirectTo: redirectUrl,
          queryParams: {
            access_type: "offline",
            prompt: "consent",
          },
        },
      });

      if (signInError) {
        throw signInError;
      }
    } catch (err) {
      console.error(`Error signing in with ${provider}:`, err);
      setError(
        err instanceof Error
          ? err.message
          : t('errors.generic')
      );
      setLoading(null);
    }
  };

  return (
    <div className="min-h-screen w-full bg-[#f5f6f8] grid lg:grid-cols-[minmax(420px,0.9fr)_minmax(560px,1.1fr)] text-slate-950 selection:bg-blue-200" role="main">
      <div className="relative flex flex-col justify-center px-8 sm:px-16 lg:px-24 xl:px-32">

        <div className="absolute top-8 left-8 sm:left-12 lg:left-16">
          <Button
            variant="ghost"
            size="sm"
            className="text-slate-500 hover:text-slate-950 hover:bg-black/[0.04] tracking-wide text-xs"
            asChild
          >
            <Link href="/">
              <Icon icon="solar:arrow-left-linear" className="mr-2" width="16" />
              {t('backToHome')}
            </Link>
          </Button>
        </div>

        <div className="w-full max-w-sm mx-auto mt-16 lg:mt-0">
          <div className="mb-10">
            <RecorderBrand className="mb-5" />
            <h1 className="text-3xl sm:text-4xl font-semibold tracking-[-0.04em] text-slate-950 mb-3">
              {t('title')}
            </h1>
            <p className="text-slate-500 text-md leading-relaxed">
              {t('subtitle')}
            </p>
          </div>

          <div className="space-y-4" role="group" aria-label={t('providers.groupLabel') || 'Sign in options'}>
            {providers.map((providerConfig) => (
              <Button
                key={providerConfig.provider}
                onClick={() => handleOAuthSignIn(providerConfig.provider)}
                disabled={loading !== null}
                variant="outline"
                size="lg"
                className={`w-full h-12 gap-3 text-slate-800 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-all font-medium rounded-xl active:scale-[0.99] ${providerConfig.bgClass} disabled:opacity-50 disabled:cursor-not-allowed`}
                aria-label={`${t(`providers.${providerConfig.provider}`)} sign in`}
              >
                {loading === providerConfig.provider ? (
                  <>
                    <Icon
                      icon="svg-spinners:ring-resize"
                      className="w-5 h-5"
                    />
                    <span>{t('providers.loading')}</span>
                  </>
                ) : (
                  <>
                    <Icon
                      icon={providerConfig.icon}
                      className={`${providerConfig.iconColor || 'text-slate-800'} size-5`}
                    />
                    <span>{t(`providers.${providerConfig.provider}`)}</span>
                  </>
                )}
              </Button>
            ))}
          </div>

          {error && (
            <div className="mt-4 p-3 bg-red-500/10 border border-red-500/20 rounded" role="alert" aria-live="polite">
              <p className="text-red-400 text-sm">{error}</p>
            </div>
          )}

          <p className="mt-12 text-sm text-slate-500 leading-relaxed">
            {t.rich('disclaimer', {
              terms: (chunks) => <Link href="/terms" target="_blank" className="text-slate-700 hover:text-slate-950 underline decoration-black/20 underline-offset-4 transition-colors">{chunks}</Link>,
              privacy: (chunks) => <Link href="/privacy" target="_blank" className="text-slate-700 hover:text-slate-950 underline decoration-black/20 underline-offset-4 transition-colors">{chunks}</Link>
            })}
          </p>
        </div>
      </div>
      <div className="hidden lg:grid relative w-full min-h-screen place-items-center overflow-hidden border-l border-black/[0.06] bg-[#e9edf3] p-16" aria-hidden="true">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_70%_18%,rgba(96,165,250,0.24),transparent_34%),radial-gradient(circle_at_25%_82%,rgba(167,139,250,0.18),transparent_34%)]" />
        <div className="absolute inset-0 opacity-45 [background-image:radial-gradient(rgba(71,85,105,0.2)_0.7px,transparent_0.7px)] [background-size:18px_18px]" />
        <div className="relative w-full max-w-3xl overflow-hidden rounded-[28px] border border-white/90 bg-white/75 shadow-[0_2px_4px_rgba(15,23,42,0.06),0_30px_100px_rgba(51,65,85,0.20)] backdrop-blur-2xl">
          <div className="flex h-12 items-center border-b border-black/[0.07] px-4">
            <div className="flex gap-2"><span className="size-3 rounded-full bg-[#ff5f57]" /><span className="size-3 rounded-full bg-[#febc2e]" /><span className="size-3 rounded-full bg-[#28c840]" /></div>
            <div className="mx-auto rounded-lg border border-black/[0.06] bg-black/[0.035] px-20 py-1.5 text-[11px] text-slate-500">recorder.local</div>
          </div>
          <div className="grid aspect-[1.45] grid-cols-[92px_1fr] bg-[#f4f6f9]">
            <div className="border-r border-black/[0.06] bg-white/80 p-3">
              <div className="mb-6 size-10 rounded-xl bg-blue-600 shadow-lg shadow-blue-500/20" />
              <div className="space-y-3">{[0,1,2,3,4].map((item) => <div key={item} className={`h-10 rounded-xl ${item === 1 ? 'bg-blue-50 ring-1 ring-blue-100' : 'bg-black/[0.035]'}`} />)}</div>
            </div>
            <div className="flex flex-col p-5">
              <div className="mb-5 flex items-center justify-between"><div className="h-5 w-36 rounded-md bg-slate-900/90" /><div className="h-9 w-24 rounded-xl bg-slate-900" /></div>
              <div className="grid min-h-0 flex-1 place-items-center rounded-2xl border border-black/[0.06] bg-white shadow-inner">
                <div className="relative aspect-video w-[78%] overflow-hidden rounded-xl bg-gradient-to-br from-blue-500 via-indigo-500 to-violet-500 shadow-2xl shadow-indigo-900/20">
                  <div className="absolute inset-5 rounded-lg border border-white/25 bg-white/15 backdrop-blur-md" />
                  <div className="absolute bottom-4 left-1/2 h-10 w-32 -translate-x-1/2 rounded-full bg-black/75" />
                </div>
              </div>
              <div className="mt-5 h-16 rounded-xl border border-black/[0.06] bg-white p-3"><div className="h-full rounded-lg bg-blue-100"><div className="h-full w-2/3 rounded-lg bg-blue-500/70" /></div></div>
            </div>
          </div>
        </div>
      </div>

    </div>
  );
}
