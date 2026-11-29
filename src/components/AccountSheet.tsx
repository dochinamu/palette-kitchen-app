"use client";

import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { withErrorDetail } from "@/lib/oauth-error";
import { useAuth } from "@/components/AnonymousAuthProvider";
import {
  getBrowserEnvServerSnapshot,
  getBrowserEnvSnapshot,
  subscribeBrowserEnv,
} from "@/lib/browser-env";
import {
  linkGoogleAccount,
  signInWithGoogleAccount,
  signOutToAnonymousSession,
} from "@/lib/supabase";

interface AccountSheetProps {
  isOpen: boolean;
  onClose: () => void;
  hasRecipes: boolean;
  errorMessage?: string;
  onErrorMessageChange?: (message: string) => void;
}

export function AccountSheet({
  isOpen,
  onClose,
  hasRecipes,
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
  const [showSignInConfirm, setShowSignInConfirm] = useState(false);

  if (!isOpen) {
    return null;
  }

  const isConnectedGoogle = Boolean(user && !isAnonymous);
  const isInAppBrowser = browserEnv.inAppBrowser !== null;

  function handleClose() {
    if (isSubmitting) {
      return;
    }
    setShowSignInConfirm(false);
    onClose();
  }

  async function handleLinkGoogle() {
    if (isSubmitting) {
      return;
    }

    setIsSubmitting(true);
    onErrorMessageChange?.("");
    try {
      await linkGoogleAccount(window.location.href);
    } catch (error) {
      console.error("Failed to link Google account:", error);
      onErrorMessageChange?.(withErrorDetail("구글 계정을 연결하지 못했어요. 다시 시도해 주세요.", error));
      setIsSubmitting(false);
    }
  }

  async function handleSignInGoogle() {
    if (isSubmitting) {
      return;
    }

    setIsSubmitting(true);
    onErrorMessageChange?.("");
    try {
      await signInWithGoogleAccount(window.location.href);
    } catch (error) {
      console.error("Failed to sign in with Google:", error);
      onErrorMessageChange?.(withErrorDetail("구글 계정을 연결하지 못했어요. 다시 시도해 주세요.", error));
      setIsSubmitting(false);
    }
  }

  function handleClickExistingAccount() {
    if (isSubmitting) {
      return;
    }

    if (hasRecipes) {
      setShowSignInConfirm(true);
      return;
    }

    void handleSignInGoogle();
  }

  async function handleSignOut() {
    if (isSubmitting) {
      return;
    }

    setIsSubmitting(true);
    onErrorMessageChange?.("");
    try {
      await signOutToAnonymousSession();
      setShowSignInConfirm(false);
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
                  구글 계정을 연결하면 폰을 바꾸거나 홈 화면 아이콘으로 열어도 담은 레시피가 그대로 보여요.
                </p>

                {errorMessage && (
                  <p className="mt-3 rounded-xl bg-tomato-light px-3.5 py-2.5 text-xs leading-relaxed text-tomato">
                    {errorMessage}
                  </p>
                )}

                {showSignInConfirm ? (
                  <div className="mt-5 rounded-xl bg-placeholder p-4">
                    <p className="text-sm leading-relaxed text-foreground">
                      지금 이 브라우저에서 담은 레시피는 옮겨지지 않아요. 그래도 들어갈까요?
                    </p>
                    <div className="mt-4 flex gap-2.5">
                      <button
                        type="button"
                        disabled={isSubmitting}
                        onClick={() => setShowSignInConfirm(false)}
                        className="flex-1 rounded-xl border border-line bg-background py-3 text-sm font-medium text-foreground disabled:opacity-40"
                      >
                        취소
                      </button>
                      <button
                        type="button"
                        disabled={isSubmitting}
                        onClick={() => void handleSignInGoogle()}
                        className="flex-1 rounded-xl bg-tomato py-3 text-sm font-semibold text-white disabled:opacity-40"
                      >
                        들어가기
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="mt-5 flex flex-col items-center gap-3">
                    <button
                      type="button"
                      disabled={isSubmitting}
                      onClick={() => void handleLinkGoogle()}
                      className="w-full rounded-xl bg-tomato py-3.5 text-sm font-semibold text-white disabled:opacity-40"
                    >
                      구글 계정 연결하기
                    </button>

                    <button
                      type="button"
                      disabled={isSubmitting}
                      onClick={handleClickExistingAccount}
                      className="py-1 text-xs font-medium text-muted underline underline-offset-4 disabled:opacity-40"
                    >
                      이미 연결한 계정이 있어요
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        <div className="mt-6 text-center">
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
