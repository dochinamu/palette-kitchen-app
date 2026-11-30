"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { useAuth } from "@/components/AnonymousAuthProvider";
import { track } from "@/lib/track";

/** 화면을 옮길 때마다 page_view를 남긴다. 익명 로그인이 끝난 뒤부터. */
export function PageViewTracker() {
  const pathname = usePathname();
  const { isReady, user } = useAuth();
  const userId = user?.id ?? null;

  useEffect(() => {
    if (!isReady || !userId || !pathname) {
      return;
    }
    track("page_view", { path: pathname });
  }, [isReady, userId, pathname]);

  return null;
}
