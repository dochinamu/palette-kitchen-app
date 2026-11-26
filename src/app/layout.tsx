import type { Metadata, Viewport } from "next";
import { Sniglet } from "next/font/google";
import { AnonymousAuthProvider } from "@/components/AnonymousAuthProvider";
import "./globals.css";

const sniglet = Sniglet({
  subsets: ["latin"],
  weight: "800",
  variable: "--font-sniglet",
});

export const metadata: Metadata = {
  title: "Palette Kitchen",
  description: "저장만 하던 레시피가 오늘 저녁이 돼요",
  openGraph: {
    title: "Palette Kitchen",
    description: "저장만 하던 레시피가 오늘 저녁이 돼요",
  },
  twitter: {
    card: "summary_large_image",
    title: "Palette Kitchen",
    description: "저장만 하던 레시피가 오늘 저녁이 돼요",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#FFFFFF",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ko" className={`h-full ${sniglet.variable}`}>
      <head>
        <link
          rel="stylesheet"
          crossOrigin="anonymous"
          href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css"
        />
      </head>
      <body className="min-h-full bg-background text-foreground antialiased">
        <AnonymousAuthProvider>
          <div className="mx-auto flex min-h-dvh w-full max-w-[430px] flex-col bg-background">
            {children}
          </div>
        </AnonymousAuthProvider>
      </body>
    </html>
  );
}
