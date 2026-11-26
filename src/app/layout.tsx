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
  description: "영상 속 레시피를 간편하게 모아보는 나만의 키친",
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
