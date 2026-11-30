import { Suspense } from "react";
import type { Metadata, Viewport } from "next";
import { AnonymousAuthProvider } from "@/components/AnonymousAuthProvider";
import { ImportJobsProvider } from "@/components/ImportJobsProvider";
import { ImportRecipeFlow } from "@/components/ImportRecipeFlow";
import { InAppBrowserBanner } from "@/components/InAppBrowserBanner";
import { NavigationHistoryTracker } from "@/components/NavigationHistoryTracker";
import { fredoka } from "./fonts";
import "./globals.css";

export const metadata: Metadata = {
  title: "Palette Kitchen",
  description: "고른 한 끼의 재료로 다음 끼니까지 이어 드려요",
  openGraph: {
    title: "Palette Kitchen",
    description: "고른 한 끼의 재료로 다음 끼니까지 이어 드려요",
  },
  twitter: {
    card: "summary_large_image",
    title: "Palette Kitchen",
    description: "고른 한 끼의 재료로 다음 끼니까지 이어 드려요",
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
            <div className="mx-auto flex min-h-dvh w-full max-w-[430px] flex-col bg-background">
              <InAppBrowserBanner />
              {children}
            </div>
            <ImportRecipeFlow />
          </ImportJobsProvider>
        </AnonymousAuthProvider>
      </body>
    </html>
  );
}
