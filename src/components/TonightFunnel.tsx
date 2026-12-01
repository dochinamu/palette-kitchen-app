"use client";

import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { useRouter } from "next/navigation";
import { fredoka } from "@/app/fonts";
import { track } from "@/lib/track";
import { RemainingImportsBadge } from "@/components/RemainingImportsBadge";
import { AccountButton } from "@/components/AccountButton";
import { AccountSheet } from "@/components/AccountSheet";
import { useAuth } from "@/components/AnonymousAuthProvider";
import { useImportJobs } from "@/components/ImportJobsProvider";
import { parseOAuthErrorFromUrl } from "@/lib/oauth-error";
import { fetchUserRecipes } from "@/lib/recipes";
import { navigateBackOrFallback } from "@/lib/navigation-history";
import { openRecipe } from "@/lib/open-recipe";
import { getSupabaseAccessToken } from "@/lib/supabase";
import { extractYouTubeVideoId } from "@/lib/youtube";
import type { CourseVideo, Recipe } from "@/types/recipe";

const MAX_MENU_LENGTH = 30;
// 뭘 먹을지 바로 안 떠오르는 사람을 위한 예시. 재료를 묶음으로 사게 되는 메뉴라 이어 먹기의 첫 끼로 맞는다.
const EXAMPLE_MENUS = ["김치찌개", "제육볶음", "카레", "다이어트 바스크치즈케이크"];

function looksLikeLink(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed || /\s/.test(trimmed)) {
    return false;
  }
  return (
    /^https?:\/\//i.test(trimmed) ||
    /^(www\.|m\.)?(youtube\.com|youtu\.be|instagram\.com|tiktok\.com|vm\.tiktok\.com|vt\.tiktok\.com)\//i.test(
      trimmed,
    )
  );
}

// 여러 줄이거나 메뉴 이름보다 길면 레시피 글로 보고 그대로 읽는다(인스타 본문, 댓글 레시피 등).
function looksLikeRecipeText(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed || looksLikeLink(trimmed)) {
    return false;
  }
  return /\n/.test(trimmed) || trimmed.length > MAX_MENU_LENGTH;
}

export function TonightFunnel({
  showBack = false,
  variant = "page",
  onClose,
  initialText = "",
  autoStart = false,
}: {
  showBack?: boolean;
  /** sheet: 내 코스의 + 버튼에서 아래에서 올라오는 창 */
  variant?: "page" | "sheet";
  onClose?: () => void;
  /** 전체에서 검색했는데 없을 때, 그 검색어로 바로 영상을 찾아 담는다. */
  initialText?: string;
  autoStart?: boolean;
}) {
  const isSheet = variant === "sheet";
  const router = useRouter();
  const { user, isReady } = useAuth();
  const userId = user?.id ?? null;
  const { startImportInputJob, openActiveImportModal, recipesRevision } =
    useImportJobs();
  const [savedRecipes, setSavedRecipes] = useState<Recipe[]>([]);

  const [inputText, setInputText] = useState(initialText);
  const [isFindingVideo, setIsFindingVideo] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [isAccountSheetOpen, setIsAccountSheetOpen] = useState(false);
  const [accountErrorMessage, setAccountErrorMessage] = useState("");

  const trimmedInput = inputText.trim();
  const isLink = looksLikeLink(trimmedInput);

  useEffect(() => {
    if (isSheet) {
      return;
    }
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
  }, [router, isSheet]);

  // 이미 담은 영상이면 다시 읽지 않고 그 레시피로 바로 간다.
  useEffect(() => {
    if (!isReady || !userId) {
      return;
    }
    let active = true;
    fetchUserRecipes(userId)
      .then((list) => {
        if (active) {
          setSavedRecipes(list);
        }
      })
      .catch((error) => {
        console.error("Failed to fetch saved recipes for home:", error);
      });
    return () => {
      active = false;
    };
  }, [isReady, userId, recipesRevision]);

  function findSavedRecipe(videoId: string | null, url: string | null): Recipe | null {
    const list = user ? savedRecipes : [];
    return (
      list.find(
        (recipe) =>
          (videoId && recipe.video_id === videoId) ||
          (url && (recipe.source_url === url || recipe.video_url === url)),
      ) ?? null
    );
  }

  async function findTopVideo(menu: string): Promise<CourseVideo | null> {
    const accessToken = await getSupabaseAccessToken();
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (accessToken) {
      headers.Authorization = `Bearer ${accessToken}`;
    }
    const response = await fetch("/api/youtube/search", {
      method: "POST",
      headers,
      body: JSON.stringify({ menu }),
    });
    const data = (await response.json().catch(() => ({}))) as {
      videos?: CourseVideo[];
      error?: string;
    };
    if (!response.ok || !Array.isArray(data.videos)) {
      throw new Error(data.error?.trim() || "영상을 찾는 중 문제가 생겼어요");
    }
    return data.videos[0] ?? null;
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void startFromText(trimmedInput, "typed");
  }

  function handlePickExample(menu: string) {
    setInputText(menu);
    track("example_menu", { menu });
    void startFromText(menu, "example");
  }

  async function startFromText(
    text: string,
    how: "typed" | "example" | "auto" = "typed",
  ) {
    if (!text || isFindingVideo) {
      return;
    }
    const isRecipeText = looksLikeRecipeText(text);
    track("start", {
      kind: isRecipeText ? "text" : looksLikeLink(text) ? "link" : "menu",
      text: text.slice(0, 200),
      how,
      where: isSheet ? "sheet" : "home",
    });
    (document.activeElement as HTMLElement | null)?.blur();
    setErrorMessage("");

    if (isRecipeText) {
      startImportInputJob(text, null);
      openActiveImportModal();
      onClose?.();
      return;
    }

    if (looksLikeLink(text)) {
      const saved = findSavedRecipe(extractYouTubeVideoId(text), text);
      if (saved) {
        onClose?.();
        openRecipe(router, saved.id);
        return;
      }
      startImportInputJob(text, null);
      openActiveImportModal();
      onClose?.();
      return;
    }

    const menu = text.slice(0, MAX_MENU_LENGTH);
    setIsFindingVideo(true);
    try {
      const video = await findTopVideo(menu);
      if (!video) {
        setErrorMessage(`${menu} 영상을 찾지 못했어요. 다른 이름으로 써 주세요.`);
        return;
      }
      const saved = findSavedRecipe(video.video_id, video.url);
      if (saved) {
        onClose?.();
        openRecipe(router, saved.id);
        return;
      }
      startImportInputJob(video.url, null, {
        title: video.title,
        thumbnailUrl: video.thumbnail_url,
        menuName: menu,
      });
      openActiveImportModal();
      onClose?.();
    } catch (error) {
      console.error("Failed to find a video for menu:", error);
      setErrorMessage(
        error instanceof Error ? error.message : "영상을 찾는 중 문제가 생겼어요",
      );
    } finally {
      setIsFindingVideo(false);
    }
  }

  const autoStartedRef = useRef(false);
  useEffect(() => {
    if (!autoStart || autoStartedRef.current || !initialText.trim()) {
      return;
    }
    autoStartedRef.current = true;
    queueMicrotask(() => {
      void startFromText(initialText.trim(), "auto");
    });
    // 처음 열릴 때 한 번만 시작한다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoStart, initialText]);

  async function handlePaste() {
    try {
      const text = await navigator.clipboard.readText();
      if (looksLikeRecipeText(text)) {
        // 한 줄 입력칸에 넣으면 줄바꿈이 사라지니 바로 읽는다.
        void startFromText(text.trim(), "typed");
        return;
      }
      if (text.trim()) {
        setInputText(text.trim());
        setErrorMessage("");
      }
    } catch {
      // 붙여넣기 권한이 없으면 사람이 직접 붙여넣는다.
    }
  }

  const formNode = (
      <form
        onSubmit={handleSubmit}
        className={`flex flex-1 flex-col bg-background ${
          isSheet ? "" : "mt-2 rounded-t-[28px]"
        }`}
      >
        <main className={isSheet ? "px-6 pt-2" : "px-6 pt-9"}>
          <h1 className="text-[26px] leading-[1.38] font-bold tracking-[-0.02em] text-foreground">
            오늘 저녁,
            <br />
            뭐가 먹고 싶어요?
          </h1>
          <p className="mt-2.5 text-[15px] leading-relaxed text-muted">
            고른 한 끼의 재료로 다음 끼니까지 이어 드려요
          </p>

          <div className="mt-10 flex items-end gap-3 border-b-2 border-line pb-3 transition-colors focus-within:border-point">
            <input
              type="text"
              value={inputText}
              onChange={(event) => {
                setInputText(event.target.value);
                if (errorMessage) {
                  setErrorMessage("");
                }
              }}
              onPaste={(event) => {
                const pasted = event.clipboardData.getData("text");
                if (looksLikeRecipeText(pasted)) {
                  event.preventDefault();
                  void startFromText(pasted.trim(), "typed");
                }
              }}
              placeholder="메뉴 이름, 링크, 레시피 글"
              enterKeyHint="go"
              autoComplete="off"
              disabled={isFindingVideo}
              className="min-w-0 flex-1 bg-transparent text-[22px] font-semibold tracking-[-0.01em] text-foreground placeholder:font-medium placeholder:text-hint focus:outline-none disabled:opacity-60"
            />
            {!trimmedInput && (
              <button
                type="button"
                onClick={() => void handlePaste()}
                className="mb-0.5 shrink-0 rounded-lg bg-surface px-3 py-1.5 text-sm font-semibold text-foreground active:bg-surface-pressed"
              >
                붙여넣기
              </button>
            )}
          </div>

          {errorMessage && (
            <p className="mt-3 text-sm leading-relaxed text-danger">{errorMessage}</p>
          )}

          {!trimmedInput && (
            <div className="mt-6 flex flex-wrap gap-2">
              {EXAMPLE_MENUS.map((menu) => (
                <button
                  key={menu}
                  type="button"
                  onClick={() => handlePickExample(menu)}
                  className="rounded-full bg-surface px-4 py-2.5 text-[15px] font-medium text-foreground transition-[transform,background-color] active:scale-[0.97] active:bg-surface-pressed"
                >
                  {menu}
                </button>
              ))}
            </div>
          )}
        </main>

        <div className="sticky bottom-0 mt-auto bg-background px-5 pt-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          <button
            type="submit"
            disabled={!trimmedInput || isFindingVideo}
            className={`h-14 w-full rounded-2xl bg-point text-[17px] font-semibold text-white transition-[transform,opacity] active:scale-[0.98] disabled:active:scale-100 ${
              isFindingVideo ? "disabled:opacity-80" : "disabled:opacity-30"
            }`}
          >
            {isFindingVideo
              ? "영상을 찾고 있어요"
              : isLink
                ? "레시피 읽기"
                : "레시피 찾기"}
          </button>
        </div>
      </form>
  );

  if (isSheet) {
    return (
      <div
        className="fixed inset-0 z-40 flex items-end justify-center bg-black/35"
        onClick={onClose}
      >
        <div
          className="sheet-up flex max-h-[92dvh] min-h-[78dvh] w-full max-w-[430px] flex-col overflow-y-auto rounded-t-[28px] bg-background"
          onClick={(event) => event.stopPropagation()}
        >
          <div className="flex justify-end px-3 pt-3">
            <button
              type="button"
              onClick={onClose}
              aria-label="닫기"
              className="flex h-10 w-10 items-center justify-center rounded-full text-foreground active:bg-surface"
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
                className="h-5 w-5"
                aria-hidden="true"
              >
                <path d="M6 6L18 18M18 6L6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              </svg>
            </button>
          </div>
          {formNode}
        </div>
      </div>
    );
  }

  return (
    <div className="relative flex flex-1 flex-col bg-band">
      <header className="flex h-16 shrink-0 items-center justify-between px-4 pt-2">
        {showBack ? (
          <button
            type="button"
            onClick={() => navigateBackOrFallback(router, "/")}
            aria-label="뒤로 가기"
            className="-ml-1 flex h-10 w-10 items-center justify-center rounded-full text-foreground"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              className="h-6 w-6"
              aria-hidden="true"
            >
              <path
                d="M15 5L8 12L15 19"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
        ) : (
          <span
            className={`${fredoka.className} pl-1 text-[22px] leading-none font-semibold tracking-tight text-point`}
          >
            Palette Kitchen
          </span>
        )}

        {!showBack && (
          <div className="flex items-center gap-1.5">
          <RemainingImportsBadge />
          <AccountButton
            onClick={() => {
              setAccountErrorMessage("");
              setIsAccountSheetOpen(true);
            }}
          />
          </div>
        )}
      </header>

      {formNode}

      <AccountSheet
        isOpen={isAccountSheetOpen}
        onClose={() => setIsAccountSheetOpen(false)}
        errorMessage={accountErrorMessage}
        onErrorMessageChange={setAccountErrorMessage}
      />
    </div>
  );
}
