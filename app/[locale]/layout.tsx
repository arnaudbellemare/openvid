import { NextIntlClientProvider } from 'next-intl';
import { getMessages, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { locales, type Locale } from '@/i18n';
import { TooltipProvider } from "@/components/ui/tooltip";
import type { Metadata, Viewport } from 'next';
import "../globals.css";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  userScalable: true,
  colorScheme: "dark light",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#000000" },
  ],
};

type Props = {
  params: Promise<{ locale: string }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000';
  
  const languages: Record<string, string> = {};
  locales.forEach((loc) => {
    languages[loc] = `${baseUrl}/${loc}`;
  });

  const ogLocaleMap: Record<string, string> = {
    en: 'en_US',
    es: 'es_ES',
    ru: 'ru_RU',
    ko: 'ko_KR'
  };

  const currentOgLocale = ogLocaleMap[locale] || 'en_US';
  const alternateLocales = locales.filter(l => l !== locale).map(l => ogLocaleMap[l]);
  const localized = {
    en: { title: "Recorder | Screen recording, refined", description: "Free, privacy-first browser video editor for polished product demos, cinematic zooms, device mockups, and 4K export.", keywords: ["screen recorder", "browser video editor", "product demo creator"], alt: "Recorder screen-recording and video-editing interface" },
    es: { title: "Recorder | Grabación de pantalla perfeccionada", description: "Editor de vídeo gratuito y privado en el navegador para crear demos, zooms cinematográficos, mockups y exportaciones 4K.", keywords: ["grabador de pantalla", "editor de vídeo online", "creador de demos"], alt: "Interfaz de grabación y edición de vídeo de Recorder" },
    ru: { title: "Recorder | Продвинутая запись экрана", description: "Бесплатный конфиденциальный видеоредактор в браузере для демо, плавного зума, мокапов устройств и экспорта в 4K.", keywords: ["запись экрана", "видеоредактор в браузере", "создание демо"], alt: "Интерфейс записи экрана и видеомонтажа Recorder" },
    ko: { title: "Recorder | 더 정교한 화면 녹화", description: "제품 데모, 시네마틱 줌, 기기 목업, 4K 내보내기를 위한 무료 개인정보 보호 중심 브라우저 동영상 편집기입니다.", keywords: ["화면 녹화", "브라우저 동영상 편집기", "제품 데모 제작"], alt: "Recorder 화면 녹화 및 동영상 편집 인터페이스" },
  }[locale as Locale] ?? { title: "Recorder", description: "Privacy-first browser video editor.", keywords: ["video editor"], alt: "Recorder video editor" };

  return {
    metadataBase: new URL(baseUrl),
    title: {
      default: localized.title,
      template: "%s | Recorder",
    },
    description: localized.description,
    applicationName: "Recorder",
    generator: "Next.js",
    category: "design tool",
    keywords: ["Recorder", ...localized.keywords],
    authors: [{ name: "Cristian Olivera", url: "https://github.com/CristianOlivera1" }],
    creator: "Cristian Olivera",
    publisher: "Recorder",
    robots: {
      index: true,
      follow: true,
      nocache: false,
      googleBot: {
        index: true,
        follow: true,
        "max-video-preview": -1,
        "max-image-preview": "large",
        "max-snippet": -1,
      },
    },
    icons: {
      icon: "/images/metadata/favicon.svg",
      shortcut: "/images/metadata/shortcut.svg",
      apple: "/images/metadata/apple.svg",
    },
    appleWebApp: {
      title: "Recorder",
      statusBarStyle: "black-translucent",
      capable: true,
    },
    twitter: {
      card: "summary_large_image",
      creator: "@cristianolivera",
    },
    other: {
      "msapplication-TileColor": "#000000",
      "format-detection": "telephone=no",
    },
    alternates: {
      canonical: `${baseUrl}/${locale}`,
      languages,
    },
    openGraph: {
      type: "website",
      siteName: "Recorder",
      images: [
        {
          url: "/images/pages/demo-hero-poster2.webp",
          width: 1500,
          height: 844,
          alt: localized.alt,
          type: "image/webp",
        },
      ],
      locale: currentOgLocale,
      alternateLocale: alternateLocales,
    },
  };
}

export function generateStaticParams() {
  return locales.map((locale) => ({ locale }));
}

// 5. Layout Principal
export default async function LocaleLayout({
  children,
  params
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;

  if (!locales.includes(locale as Locale)) {
    notFound();
  }

  setRequestLocale(locale);
  const messages = await getMessages();

  return (
    <html lang={locale}>
      <body className="font-sans antialiased">
        <NextIntlClientProvider key={locale} messages={messages} locale={locale}>
          <TooltipProvider delayDuration={200}>
            {children}
          </TooltipProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
