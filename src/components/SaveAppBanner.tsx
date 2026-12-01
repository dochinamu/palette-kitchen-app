"use client";

import { useSyncExternalStore } from "react";
import Link from "next/link";
import {
  getBrowserEnvServerSnapshot,
  getBrowserEnvSnapshot,
  subscribeBrowserEnv,
} from "@/lib/browser-env";
import { track } from "@/lib/track";

// 첫 화면 질문에 있던 홈 화면 추가 배너와 같은 키를 쓴다. 한 번 닫았으면 다시 안 띄운다.
const HOME_GUIDE_DISMISSED_KEY = "pk-home-guide-dismissed";
const HOME_GUIDE_DISMISSED_EVENT = "palette-kitchen:home-guide-dismissed";

function subscribeDismissed(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(HOME_GUIDE_DISMISSED_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(HOME_GUIDE_DISMISSED_EVENT, callback);
  };
}

function getDismissedSnapshot(): boolean {
  try {
    return window.localStorage.getItem(HOME_GUIDE_DISMISSED_KEY) === "1";
  } catch {
    return false;
  }
}

function getDismissedServerSnapshot(): boolean {
  return true;
}

function subscribeNothing() {
  return () => {};
}

function getIsMacSnapshot(): boolean {
  return /Mac/i.test(navigator.userAgent || "");
}

function getIsMacServerSnapshot(): boolean {
  return false;
}

/**
 * 담은 레시피가 생긴 사람에게 다시 들어올 길을 알려 준다.
 * 휴대폰이면 홈 화면 아이콘 안내(구글 계정 연결도 그 화면에 있다), PC면 북마크 단축키.
 */
export function SaveAppBanner() {
  const browserEnv = useSyncExternalStore(
    subscribeBrowserEnv,
    getBrowserEnvSnapshot,
    getBrowserEnvServerSnapshot,
  );
  const isDismissed = useSyncExternalStore(
    subscribeDismissed,
    getDismissedSnapshot,
    getDismissedServerSnapshot,
  );
  const isMac = useSyncExternalStore(subscribeNothing, getIsMacSnapshot, getIsMacServerSnapshot);

  const isPhone = browserEnv.isIOS || browserEnv.isAndroid;
  if (isDismissed || browserEnv.inAppBrowser !== null || browserEnv.isStandalone) {
    return null;
  }

  function handleDismiss() {
    track("save_banner", { action: "dismiss", device: isPhone ? "phone" : "pc" });
    try {
      window.localStorage.setItem(HOME_GUIDE_DISMISSED_KEY, "1");
    } catch {
      // 저장이 안 되면 이번에만 닫힌다.
    }
    window.dispatchEvent(new Event(HOME_GUIDE_DISMISSED_EVENT));
  }

  return (
    <div className="flex items-center rounded-xl bg-point-light pr-1.5">
      {isPhone ? (
        <Link
          href="/guide/home-screen"
          onClick={() => track("save_banner", { action: "open", device: "phone" })}
          className="flex min-w-0 flex-1 items-center justify-between gap-2 py-3 pr-1 pl-4 text-[14px] font-medium text-foreground"
        >
          <span className="truncate">홈 화면에 아이콘 추가하기</span>
          <svg viewBox="0 0 24 24" fill="none" className="h-4 w-4 shrink-0 text-hint" aria-hidden="true">
            <path d="M9 6L15 12L9 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </Link>
      ) : (
        <p className="min-w-0 flex-1 py-3 pr-1 pl-4 text-[14px] font-medium text-foreground">
          북마크해 두면 다음에 바로 열 수 있어요 ({isMac ? "⌘" : "Ctrl"}+D)
        </p>
      )}
      <button
        type="button"
        onClick={handleDismiss}
        aria-label="닫기"
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-hint"
      >
        <svg viewBox="0 0 24 24" fill="none" className="h-3.5 w-3.5" aria-hidden="true">
          <path d="M7 7L17 17M17 7L7 17" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
      </button>
    </div>
  );
}
