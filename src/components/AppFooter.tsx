"use client";

import Link from "next/link";
import { track } from "@/lib/track";

export const INSTAGRAM_URL = "https://www.instagram.com/palettekitch.en/";

/** 홈 목록 맨 아래. 인스타그램, 의견 보내기, 개인정보처리방침. */
export function AppFooter() {
  return (
    <footer className="mt-auto flex items-center justify-center gap-5 pt-12 pb-2 text-[13px] text-muted">
      <a
        href={INSTAGRAM_URL}
        target="_blank"
        rel="noopener noreferrer"
        onClick={() => track("instagram", { where: "footer" })}
        className="font-medium"
      >
        인스타그램
      </a>
      <a
        href={`mailto:3e_0nz0ne@naver.com?subject=${encodeURIComponent("[팔레트키친] 의견")}`}
        onClick={() => track("feedback", { where: "footer" })}
        className="font-medium"
      >
        의견 보내기
      </a>
      <Link href="/privacy">개인정보처리방침</Link>
    </footer>
  );
}
