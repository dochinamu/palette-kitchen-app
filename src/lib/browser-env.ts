export type InAppBrowser = "kakaotalk" | "other" | null;

function getUserAgent(): string {
  if (typeof window === "undefined" || typeof navigator === "undefined") {
    return "";
  }
  return navigator.userAgent || "";
}

export function isIOS(): boolean {
  if (typeof window === "undefined" || typeof navigator === "undefined") {
    return false;
  }

  const ua = getUserAgent();
  if (/iPad|iPhone|iPod/i.test(ua)) {
    return true;
  }

  return navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1;
}

export function isAndroid(): boolean {
  if (typeof window === "undefined" || typeof navigator === "undefined") {
    return false;
  }

  return /Android/i.test(getUserAgent());
}

export function getInAppBrowser(): InAppBrowser {
  if (typeof window === "undefined" || typeof navigator === "undefined") {
    return null;
  }

  const ua = getUserAgent();
  if (!ua) {
    return null;
  }

  if (/KAKAOTALK/i.test(ua)) {
    return "kakaotalk";
  }

  if (
    /Instagram|FBAN|FBAV|NAVER\(inapp|everytimeApp|Line\/|DaumApps/i.test(ua)
  ) {
    return "other";
  }

  return null;
}

export function isStandalone(): boolean {
  if (typeof window === "undefined" || typeof navigator === "undefined") {
    return false;
  }

  const matchesDisplayMode =
    typeof window.matchMedia === "function" &&
    window.matchMedia("(display-mode: standalone)").matches;

  const navigatorStandalone =
    (navigator as Navigator & { standalone?: boolean }).standalone === true;

  return matchesDisplayMode || navigatorStandalone;
}

export interface BrowserEnvSnapshot {
  isIOS: boolean;
  isAndroid: boolean;
  inAppBrowser: InAppBrowser;
  isStandalone: boolean;
}

const SERVER_BROWSER_ENV_SNAPSHOT: BrowserEnvSnapshot = {
  isIOS: false,
  isAndroid: false,
  inAppBrowser: null,
  isStandalone: false,
};

let cachedBrowserEnvSnapshot: BrowserEnvSnapshot | null = null;

export function getBrowserEnvServerSnapshot(): BrowserEnvSnapshot {
  return SERVER_BROWSER_ENV_SNAPSHOT;
}

export function getBrowserEnvSnapshot(): BrowserEnvSnapshot {
  if (typeof window === "undefined") {
    return SERVER_BROWSER_ENV_SNAPSHOT;
  }

  const nextIOS = isIOS();
  const nextAndroid = isAndroid();
  const nextInAppBrowser = getInAppBrowser();
  const nextStandalone = isStandalone();

  if (
    cachedBrowserEnvSnapshot &&
    cachedBrowserEnvSnapshot.isIOS === nextIOS &&
    cachedBrowserEnvSnapshot.isAndroid === nextAndroid &&
    cachedBrowserEnvSnapshot.inAppBrowser === nextInAppBrowser &&
    cachedBrowserEnvSnapshot.isStandalone === nextStandalone
  ) {
    return cachedBrowserEnvSnapshot;
  }

  cachedBrowserEnvSnapshot = {
    isIOS: nextIOS,
    isAndroid: nextAndroid,
    inAppBrowser: nextInAppBrowser,
    isStandalone: nextStandalone,
  };
  return cachedBrowserEnvSnapshot;
}

export function subscribeBrowserEnv(callback: () => void): () => void {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return () => {};
  }

  const mediaQuery = window.matchMedia("(display-mode: standalone)");
  if (typeof mediaQuery.addEventListener === "function") {
    mediaQuery.addEventListener("change", callback);
    return () => {
      mediaQuery.removeEventListener("change", callback);
    };
  }

  return () => {};
}
