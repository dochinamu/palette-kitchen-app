"use client";

import { useRouter } from "next/navigation";
import { navigateBackOrFallback } from "@/lib/navigation-history";

export function BackHeader({ fallbackUrl = "/" }: { fallbackUrl?: string }) {
  const router = useRouter();

  return (
    <header className="sticky top-0 z-20 flex h-[52px] items-center border-b border-line bg-background px-4">
      <button
        type="button"
        onClick={() => navigateBackOrFallback(router, fallbackUrl)}
        aria-label="뒤로 가기"
        className="flex h-9 w-9 items-center justify-center rounded-full text-foreground"
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="h-5 w-5"
          aria-hidden="true"
        >
          <path
            d="M15 6L9 12L15 18"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>
    </header>
  );
}
