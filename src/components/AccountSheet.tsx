"use client";

import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { readAuthDebug } from "@/lib/auth-debug";
import { track } from "@/lib/track";
import { withErrorDetail } from "@/lib/oauth-error";
import { useAuth } from "@/components/AnonymousAuthProvider";
import {
  getBrowserEnvServerSnapshot,
  getBrowserEnvSnapshot,
  subscribeBrowserEnv,
} from "@/lib/browser-env";
import { hasStoredInvite } from "@/lib/invite";
import {
  continueWithGoogle,
  signOutToAnonymousSession,
} from "@/lib/supabase";

interface AccountSheetProps {
  isOpen: boolean;
  onClose: () => void;
  hasRecipes?: boolean;
  errorMessage?: string;
  onErrorMessageChange?: (message: string) => void;
}

export function AccountSheet({
  isOpen,
  onClose,
  errorMessage = "",
  onErrorMessageChange,
}: AccountSheetProps) {
  const { user, isAnonymous } = useAuth();
  const browserEnv = useSyncExternalStore(
    subscribeBrowserEnv,
    getBrowserEnvSnapshot,
    getBrowserEnvServerSnapshot,
  );
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (!isOpen) {
    return null;
  }

  const isConnectedGoogle = Boolean(user && !isAnonymous);
  const isInAppBrowser = browserEnv.inAppBrowser !== null;

  function handleClose() {
    if (isSubmitting) {
      return;
    }
    onClose();
  }

  async function handleLinkGoogle() {
    if (isSubmitting) {
      return;
    }

    setIsSubmitting(true);
    onErrorMessageChange?.("");
    try {
      await continueWithGoogle(window.location.href);
    } catch (error) {
      console.error("Failed to link Google account:", error);
      onErrorMessageChange?.(withErrorDetail("구글 계정을 연결하지 못했어요. 다시 시도해 주세요.", error));
      setIsSubmitting(false);
    }
  }

  async function handleSignOut() {
    if (isSubmitting) {
      return;
    }

    setIsSubmitting(true);
    onErrorMessageChange?.("");
    try {
      await signOutToAnonymousSession();
      onClose();
    } catch (error) {
      console.error("Failed to sign out:", error);
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-40 flex items-end justify-center bg-black/35"
      onClick={handleClose}
    >
      <div
        className="w-full max-w-[430px] rounded-t-2xl bg-background px-5 pt-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-[0_-8px_28px_rgba(31,26,23,0.12)]"
        onClick={(event) => event.stopPropagation()}
      >
        {isConnectedGoogle ? (
          <div>
            <p className="text-[15px] font-medium leading-relaxed text-foreground">
              {user?.email
                ? `${user.email} 계정과 연결돼 있어요.`
                : "구글 계정과 연결돼 있어요."}
            </p>
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => void handleSignOut()}
              className="mt-5 w-full rounded-xl border border-line bg-background py-3 text-sm font-medium text-foreground disabled:opacity-40"
            >
              로그아웃
            </button>
          </div>
        ) : (
          <div>
            <h2 className="text-lg font-bold tracking-tight text-foreground">
              담은 레시피를 다른 곳에서도 보기
            </h2>

            {isInAppBrowser ? (
              <p className="mt-2.5 text-sm leading-relaxed text-muted">
                사파리나 크롬에서 열어야 구글 계정을 연결할 수 있어요.
              </p>
            ) : (
              <>
                <p className="mt-2 text-sm leading-relaxed text-muted">
                  구글 계정으로 계속하면 폰을 바꾸거나 홈 화면 아이콘으로 열어도 담은 레시피가 그대로 보여요.
                </p>

                {hasStoredInvite() && (
                  <p className="mt-2 text-sm font-medium leading-relaxed text-foreground">
                    사전 신청 혜택도 구글 계정으로 계속하면 바로 적용돼요.
                  </p>
                )}

                {errorMessage && (
                  <p className="mt-3 rounded-xl bg-point-light px-3.5 py-2.5 text-xs leading-relaxed text-foreground">
                    {errorMessage}
                  </p>
                )}

                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => void handleLinkGoogle()}
                  className="mt-5 w-full rounded-xl bg-point py-3.5 text-sm font-semibold text-white disabled:opacity-40"
                >
                  구글 계정으로 계속하기
                </button>
              </>
            )}
          </div>
        )}

        {typeof window !== "undefined" &&
          new URLSearchParams(window.location.search).has("debug") && (
            <pre className="mt-4 max-h-48 overflow-auto rounded-lg bg-placeholder p-2 text-[10px] leading-snug whitespace-pre-wrap text-foreground">
              {`now user=${user?.id?.slice(0, 8) ?? "none"} anon=${String(user?.is_anonymous)}\n${readAuthDebug().join("\n")}`}
            </pre>
          )}

        <div className="mt-6 flex items-center justify-center gap-5">
          <a
            href={`mailto:3e_0nz0ne@naver.com?subject=${encodeURIComponent("[팔레트키친] 의견")}`}
            onClick={() => track("feedback")}
            className="text-[13px] font-medium text-foreground underline underline-offset-4"
          >
            의견 보내기
          </a>
          <Link
            href="/privacy"
            onClick={onClose}
            className="text-[11px] text-muted underline underline-offset-4"
          >
            개인정보처리방침
          </Link>
        </div>
      </div>
    </div>
  );
}
