"use client";

import { useState, useSyncExternalStore } from "react";
import {
  getBrowserEnvServerSnapshot,
  getBrowserEnvSnapshot,
  subscribeBrowserEnv,
} from "@/lib/browser-env";

async function copyCurrentUrl(): Promise<boolean> {
  const url = window.location.href;

  if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
    try {
      await navigator.clipboard.writeText(url);
      return true;
    } catch {
      // Fallback to execCommand below
    }
  }

  try {
    const textarea = document.createElement("textarea");
    textarea.value = url;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export function InAppBrowserBanner() {
  const browserEnv = useSyncExternalStore(
    subscribeBrowserEnv,
    getBrowserEnvSnapshot,
    getBrowserEnvServerSnapshot,
  );
  const [copied, setCopied] = useState(false);

  if (browserEnv.inAppBrowser !== "other") {
    return null;
  }

  function handleOpenInChrome() {
    const intentUrl = `intent://${window.location.host}${window.location.pathname}${window.location.search}#Intent;scheme=https;package=com.android.chrome;end`;
    window.location.href = intentUrl;
  }

  async function handleCopyUrl() {
    const ok = await copyCurrentUrl();
    if (ok) {
      setCopied(true);
    }
  }

  return (
    <div className="flex items-center justify-between gap-3 border-b border-line bg-tomato-light px-4 py-2.5">
      <p className="min-w-0 flex-1 text-xs leading-snug text-foreground">
        이 앱 안에서 담은 레시피는 나중에 사라질 수 있어요. 사파리나 크롬에서 열어 주세요.
      </p>

      {browserEnv.isAndroid && (
        <button
          type="button"
          onClick={handleOpenInChrome}
          className="shrink-0 rounded-full bg-tomato px-3 py-1.5 text-xs font-semibold text-white"
        >
          크롬으로 열기
        </button>
      )}

      {browserEnv.isIOS && (
        <button
          type="button"
          onClick={() => void handleCopyUrl()}
          className="shrink-0 rounded-full bg-tomato px-3 py-1.5 text-xs font-semibold text-white"
        >
          {copied ? "복사했어요" : "주소 복사"}
        </button>
      )}
    </div>
  );
}
