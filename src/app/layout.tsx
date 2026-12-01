import { Suspense } from "react";
import type { Metadata, Viewport } from "next";
import { Analytics } from "@vercel/analytics/next";
import { AnonymousAuthProvider } from "@/components/AnonymousAuthProvider";
import { ImportJobsProvider } from "@/components/ImportJobsProvider";
import { ImportQuotaProvider } from "@/components/ImportQuotaProvider";
import { PageViewTracker } from "@/components/PageViewTracker";
import { ImportRecipeFlow } from "@/components/ImportRecipeFlow";
import { InAppBrowserBanner } from "@/components/InAppBrowserBanner";
import { NavigationHistoryTracker } from "@/components/NavigationHistoryTracker";
import { fredoka } from "./fonts";
import "./globals.css";

export const metadata: Metadata = {
  title: "Palette Kitchen",
  description: "먹고 싶은 메뉴 하나 고르면, 그 재료로 다음 끼니까지 알려 줘요",
  openGraph: {
    title: "Palette Kitchen",
    description:
      "먹고 싶은 메뉴 하나 고르면, 그 재료로 다음 끼니까지 알려 줘요",
  },
  twitter: {
    card: "summary_large_image",
    title: "Palette Kitchen",
    description:
      "먹고 싶은 메뉴 하나 고르면, 그 재료로 다음 끼니까지 알려 줘요",
  },
  appleWebApp: {
    capable: true,
    title: "팔레트키친",
    statusBarStyle: "default",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#F6F2EB",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ko" className={`h-full ${fredoka.variable}`}>
      <head>
        <link
          rel="stylesheet"
          crossOrigin="anonymous"
          href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css"
        />
      </head>
      <body className="min-h-full bg-background text-foreground antialiased">
        <Suspense fallback={null}>
          <NavigationHistoryTracker />
        </Suspense>
        <AnonymousAuthProvider>
          <ImportJobsProvider>
            <ImportQuotaProvider>
              <Suspense fallback={null}>
                <PageViewTracker />
              </Suspense>
              <div className="mx-auto flex min-h-dvh w-full max-w-[430px] flex-col bg-background">
                <InAppBrowserBanner />
                {children}
              </div>
              <ImportRecipeFlow />
            </ImportQuotaProvider>
          </ImportJobsProvider>
        </AnonymousAuthProvider>
        <Analytics />
      </body>
    </html>
  );
}
