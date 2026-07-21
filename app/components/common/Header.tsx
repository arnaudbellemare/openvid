"use client";
import { useState, useEffect } from "react";
import { cn } from "@/lib/utils";
import { Link } from "@/navigation";
import { UserMenu } from "./UserMenu";
import { MobileMenu } from "./MobileMenu";
import { LanguageSwitcher } from "./LanguageSwitcher";
import { useTranslations } from "next-intl";
import { Icon } from "@iconify/react";
import { Button } from "@/components/ui/button";
import { useRecording } from "@/app/contexts/RecordingContext";
import RecordingSetupDialog from "../ui/RecordingSetupDialog";
import { Alert, AlertTitle, AlertDescription } from "@/components/ui/alert";
import { RecorderBrand } from "@/components/ui/RecorderBrand";

export default function Header() {
  const t = useTranslations('header');
  const tRecording = useTranslations('recording.steps');

  const [isScrolled, setIsScrolled] = useState(false);
  const [isMounted, setIsMounted] = useState(false);

  const { startCountdown, stopRecording, isIdle, isRecording } = useRecording();
  const [setupDialogOpen, setSetupDialogOpen] = useState(false);
  const [showMobileAlert, setShowMobileAlert] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      setIsMounted(true);
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 20);
    };
    window.addEventListener("scroll", handleScroll);
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  const handleHeaderAction = () => {
    if (isRecording) {
      stopRecording();
      return;
    }

    const isMobile = typeof window !== "undefined" &&
      (/Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent) || window.innerWidth < 768);

    if (isMobile) {
      setShowMobileAlert(true);
      setTimeout(() => setShowMobileAlert(false), 5000);
    } else {
      setSetupDialogOpen(true);
    }
  };

  const getButtonContent = () => {
    if (!isIdle && !isRecording) {
      return <Icon icon="eos-icons:loading" className="w-4 h-4 animate-spin" aria-hidden="true" />;
    }
    if (isRecording) {
      return <div className="w-2.5 h-2.5 bg-red-500 rounded-full animate-pulse" aria-hidden="true" />;
    }
    return <Icon icon="material-symbols:cast-outline-rounded" className="w-4 h-4" aria-hidden="true" />;
  };

  return (
    <>
      <header className={cn(
        "fixed top-3 w-full z-50 px-3 transition-all duration-300",
        isScrolled ? "translate-y-0" : "translate-y-0.5"
      )}
      >
        <div className="max-w-5xl px-4 sm:px-5 mx-auto h-14 flex items-center justify-between rounded-[18px] border border-black/[0.07] bg-white/82 shadow-[0_1px_2px_rgba(15,23,42,0.06),0_14px_40px_rgba(15,23,42,0.10)] backdrop-blur-2xl">
          <Link href="/" className="group" aria-label="Recorder - Go to home">
            <RecorderBrand />
          </Link>

          <nav className="hidden md:flex items-center gap-8 text-sm font-medium text-slate-500" aria-label="Main navigation">
            <a href="#docs" className="hover:text-slate-950 transition-colors">{t('docs')}</a>
            <Link href="/donate" target="_blank" className="hover:text-slate-950 transition-colors">{t('donate')}</Link>
          </nav>

          <div className="flex items-center gap-3 sm:gap-6">
            <Button
              variant="outline"
              onClick={handleHeaderAction}
              disabled={!isIdle && !isRecording}
              aria-label={isRecording ? tRecording('step4.visual.stop') : t('screen')}
              aria-pressed={isRecording}
              className={cn(
                "transition-all hidden sm:flex",
                isRecording && "border-red-500/50 text-red-400 hover:bg-red-500/5"
              )}
            >
              {getButtonContent()}
              <span className="text-xs font-bold tracking-tight">
                {isRecording ? tRecording('step4.visual.stop') : t('screen')}
              </span>
              {!isRecording && (
                <kbd className="hidden lg:flex items-center ml-1 px-1.5 py-0.5 rounded bg-black/20 border border-white/20 text-[9px] font-black text-white/80 uppercase" aria-label="Alt + S">
                  Alt + S
                </kbd>
              )}
            </Button>

            <div className="flex items-center gap-2">
              {!isMounted ? (
                <div className="w-25 h-9 rounded-md bg-white/10 animate-pulse border border-white/5"></div>
              ) : (
                <LanguageSwitcher />
              )}

              <div className="block">
                {!isMounted ? (
                  <div className="flex items-center gap-2 px-2 py-1">
                    <div className="w-8 h-8 rounded-full bg-white/10 animate-pulse border border-white/5"></div>
                    <div className="w-24 h-4 rounded-md bg-white/10 animate-pulse"></div>
                  </div>
                ) : (
                  <UserMenu />
                )}
              </div>

              {!isMounted ? (
                <div className="w-9 h-9 rounded-md bg-white/10 animate-pulse border border-white/5"></div>
              ) : (
                <MobileMenu />
              )}
            </div>

          </div>
        </div>

        {showMobileAlert && (
          <div className="absolute top-20 left-1/2 -translate-x-1/2 w-full max-w-xs px-4">
            <Alert variant="warning" className="bg-[#0A0A0A] border-yellow-500/50" role="alert">
              <Icon icon="solar:laptop-minimalistic-broken" className="text-xl" aria-hidden="true" />
              <AlertTitle>{tRecording('step1.permissionRequired')}</AlertTitle>
              <AlertDescription>{tRecording('step1.mobileAlert')}</AlertDescription>
            </Alert>
          </div>
        )}
      </header>

      <RecordingSetupDialog
        open={setupDialogOpen}
        onClose={() => setSetupDialogOpen(false)}
        onStart={(config) => startCountdown(config)}
      />
    </>
  );
}
