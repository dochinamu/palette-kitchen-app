"use client";

import Link from "next/link";
import { track } from "@/lib/track";

export const INSTAGRAM_URL = "https://www.instagram.com/palettekitch.en/";

/**
 * 홈 맨 아래 푸터. 흰 바탕에 위쪽 선 하나로 목록과 나눈다.
 * 인스타그램과 메일(의견 보내기)은 아이콘, 개인정보처리방침은 글자.
 * 오른쪽 아래 + 버튼에 가리지 않게 아래 여백을 넉넉히 둔다.
 */
export function AppFooter() {
  return (
    <footer className="bg-background px-4 pb-[calc(100px+env(safe-area-inset-bottom,0px))]">
      <div className="flex items-center gap-5 border-t border-line px-1 pt-6 text-[13px] text-muted">
        <a
          href={INSTAGRAM_URL}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => track("instagram", { where: "footer" })}
          aria-label="인스타그램"
          className="-m-1.5 flex h-9 w-9 items-center justify-center rounded-full text-foreground active:bg-surface"
        >
          <svg viewBox="0 0 24 24" fill="none" className="h-[22px] w-[22px]" aria-hidden="true">
            <rect x="3.5" y="3.5" width="17" height="17" rx="5" stroke="currentColor" strokeWidth="1.8" />
            <circle cx="12" cy="12" r="3.8" stroke="currentColor" strokeWidth="1.8" />
            <circle cx="17.1" cy="6.9" r="1.1" fill="currentColor" />
          </svg>
        </a>
        <a
          href={`mailto:3e_0nz0ne@naver.com?subject=${encodeURIComponent("[팔레트키친] 의견")}`}
          onClick={() => track("feedback", { where: "footer" })}
          aria-label="메일로 의견 보내기"
          className="-m-1.5 flex h-9 w-9 items-center justify-center rounded-full text-foreground active:bg-surface"
        >
          <svg viewBox="0 0 24 24" fill="none" className="h-[22px] w-[22px]" aria-hidden="true">
            <rect x="3" y="5.5" width="18" height="13" rx="3" stroke="currentColor" strokeWidth="1.8" />
            <path d="M4 7.5L12 13L20 7.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </a>
        <Link href="/privacy" className="ml-auto">
          개인정보처리방침
        </Link>
      </div>
    </footer>
  );
}
