"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { AccountSheet } from "@/components/AccountSheet";
import { useAuth } from "@/components/AnonymousAuthProvider";
import {
  getBrowserEnvServerSnapshot,
  getBrowserEnvSnapshot,
  subscribeBrowserEnv,
} from "@/lib/browser-env";
import { navigateBackOrFallback } from "@/lib/navigation-history";
import { parseOAuthErrorFromUrl, withErrorDetail } from "@/lib/oauth-error";
import { fetchUserRecipes } from "@/lib/recipes";
import { continueWithGoogle } from "@/lib/supabase";

export function HomeScreenGuideView() {
  const router = useRouter();
  const { user, isReady, isAnonymous } = useAuth();
  const userId = user?.id ?? null;
  const browserEnv = useSyncExternalStore(
    subscribeBrowserEnv,
    getBrowserEnvSnapshot,
    getBrowserEnvServerSnapshot,
  );
  const [isLinking, setIsLinking] = useState(false);
  const [hasRecipes, setHasRecipes] = useState(false);
  const [isAccountSheetOpen, setIsAccountSheetOpen] = useState(false);
  const [accountErrorMessage, setAccountErrorMessage] = useState("");

  const isAndroidDevice = browserEnv.isAndroid;
  const isInAppBrowser = browserEnv.inAppBrowser !== null;
  const showGoogleBox = isReady && (!user || isAnonymous);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) {
        return;
      }
      const parsed = parseOAuthErrorFromUrl(window.location.href);
      if (!parsed) {
        return;
      }
      setAccountErrorMessage(parsed.message);
      setIsAccountSheetOpen(true);
      router.replace(parsed.cleanHref);
    });
    return () => {
      active = false;
    };
  }, [router]);

  useEffect(() => {
    if (!isReady || !userId) {
      return;
    }

    let active = true;
    fetchUserRecipes(userId)
      .then((list) => {
        if (active) {
          setHasRecipes(list.length > 0);
        }
      })
      .catch(() => {
        // Ignore recipe count fetch failure
      });

    return () => {
      active = false;
    };
  }, [isReady, userId]);

  async function handleLinkGoogle() {
    if (isLinking) {
      return;
    }

    setIsLinking(true);
    setAccountErrorMessage("");
    try {
      await continueWithGoogle(window.location.href);
    } catch (error) {
      console.error("Failed to link Google identity:", error);
      setAccountErrorMessage(withErrorDetail("구글 계정을 연결하지 못했어요. 다시 시도해 주세요.", error));
      setIsAccountSheetOpen(true);
      setIsLinking(false);
    }
  }

  return (
    <div className="flex flex-1 flex-col bg-background">
      <header className="sticky top-0 z-20 flex h-[52px] items-center justify-between border-b border-line bg-background px-4">
        <button
          type="button"
          onClick={() => navigateBackOrFallback(router, "/")}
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

      <main className="flex flex-1 flex-col px-5 pt-6 pb-12">
        <h1 className="text-xl font-bold leading-snug tracking-tight text-foreground">
          홈 화면에 아이콘을 추가해 주세요
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          아이콘으로 열면 담은 레시피가 이 폰에 계속 남아요.
        </p>

        {isAndroidDevice ? (
          <ol className="mt-7 flex flex-col gap-5">
            <li className="flex items-start gap-3">
              <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-point-light text-xs font-bold text-foreground">
                1
              </span>
              <p className="min-w-0 flex-1 text-[15px] leading-relaxed text-foreground">
                크롬 오른쪽 위의 ⋮ 버튼을 눌러 주세요.
              </p>
            </li>
            <li className="flex items-start gap-3">
              <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-point-light text-xs font-bold text-foreground">
                2
              </span>
              <p className="min-w-0 flex-1 text-[15px] leading-relaxed text-foreground">
                &apos;홈 화면에 추가&apos;나 &apos;앱 설치&apos;를 눌러 주세요.
              </p>
            </li>
          </ol>
        ) : (
          <ol className="mt-7 flex flex-col gap-5">
            <li className="flex items-start gap-3">
              <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-point-light text-xs font-bold text-foreground">
                1
              </span>
              <p className="min-w-0 flex-1 text-[15px] leading-relaxed text-foreground">
                사파리 아래쪽의 공유 버튼을 눌러 주세요. 공유 버튼이 안 보이면 ⋯ 버튼을 먼저 눌러 주세요.
              </p>
            </li>
            <li className="flex flex-col">
              <div className="flex items-start gap-3">
                <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-point-light text-xs font-bold text-foreground">
                  2
                </span>
                <p className="min-w-0 flex-1 text-[15px] leading-relaxed text-foreground">
                  목록을 아래로 내려서 &apos;홈 화면에 추가&apos;를 눌러 주세요.
                </p>
              </div>
              <div className="mt-4 flex justify-center">
                <Image
                  src="/guide/ios-share-sheet.jpg"
                  alt="사파리 공유 메뉴에서 홈 화면에 추가 선택"
                  width={281}
                  height={610}
                  unoptimized
                  className="h-auto w-full max-w-[240px] rounded-2xl border border-line"
                />
              </div>
            </li>
            <li className="flex items-start gap-3">
              <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-point-light text-xs font-bold text-foreground">
                3
              </span>
              <p className="min-w-0 flex-1 text-[15px] leading-relaxed text-foreground">
                오른쪽 위의 &apos;추가&apos;를 눌러 주세요.
              </p>
            </li>
          </ol>
        )}

        {showGoogleBox && (
          <div className="mt-9 rounded-2xl bg-placeholder p-4">
            <p className="text-xs leading-relaxed text-foreground">
              사파리에서 이미 담은 레시피는 아이콘에서 보이지 않아요. 구글 계정을 먼저 연결해 두면 아이콘에서 같은 계정으로 들어와 그대로 볼 수 있어요.
            </p>
            {isInAppBrowser ? (
              <p className="mt-3 text-xs leading-relaxed text-muted">
                사파리나 크롬에서 열어야 구글 계정을 연결할 수 있어요.
              </p>
            ) : (
              <button
                type="button"
                disabled={isLinking}
                onClick={() => void handleLinkGoogle()}
                className="mt-3.5 w-full rounded-xl bg-point py-3 text-sm font-semibold text-white disabled:opacity-50"
              >
                구글 계정으로 계속하기
              </button>
            )}
          </div>
        )}
      </main>

      <AccountSheet
        isOpen={isAccountSheetOpen}
        onClose={() => setIsAccountSheetOpen(false)}
        hasRecipes={hasRecipes}
        errorMessage={accountErrorMessage}
        onErrorMessageChange={setAccountErrorMessage}
      />
    </div>
  );
}
