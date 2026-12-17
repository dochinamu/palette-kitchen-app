"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { fredoka } from "@/app/fonts";
import { AccountButton } from "@/components/AccountButton";
import { AccountSheet } from "@/components/AccountSheet";
import { AppFooter } from "@/components/AppFooter";
import { useAuth } from "@/components/AnonymousAuthProvider";
import { FloatingAddButton } from "@/components/FloatingAddButton";
import { BoltIcon } from "@/components/BoltIcon";
import {
  IMPORT_EXHAUSTED_MESSAGE,
  useImportQuota,
} from "@/components/ImportQuotaProvider";
import { RecipeCover } from "@/components/RecipeCover";
import { RemainingImportsBadge } from "@/components/RemainingImportsBadge";
import { SaveAppBanner } from "@/components/SaveAppBanner";
import { PasteWishSheet } from "@/components/PasteWishSheet";
import { TonightFunnel } from "@/components/TonightFunnel";
import { useImportJobs } from "@/components/ImportJobsProvider";
import { navigateBackOrFallback } from "@/lib/navigation-history";
import { parseOAuthErrorFromUrl } from "@/lib/oauth-error";
import { fetchUserRecipes } from "@/lib/recipes";
import { track } from "@/lib/track";
import type { Recipe } from "@/types/recipe";

const WALL_ASPECTS = ["aspect-[4/5]", "aspect-square", "aspect-[5/6]", "aspect-[3/4]"];

const DAY_MS = 24 * 60 * 60 * 1000;

function daysBetween(from: string | null | undefined, to: number): number | null {
  const start = Date.parse(from ?? "");
  if (!Number.isFinite(start)) {
    return null;
  }
  return Math.max(0, Math.floor((to - start) / DAY_MS));
}

function describeDays(days: number): string {
  if (days >= 60) {
    return `${Math.floor(days / 30)}달`;
  }
  if (days >= 30) {
    return "한 달";
  }
  if (days >= 14) {
    return `${Math.floor(days / 7)}주`;
  }
  return `${days}일`;
}

function formatSince(createdAt: string | null | undefined): string {
  const days = daysBetween(createdAt, Date.now());
  if (days === null) {
    return "";
  }
  return days === 0 ? "오늘 담았어요" : `${describeDays(days)} 전에 담았어요`;
}

const EATEN_HOW_LABEL = {
  cook: "해 먹었어요",
  order: "시켜 먹었어요",
  go: "가서 먹었어요",
} as const;

function formatEaten(recipe: Recipe): string {
  const eatenAt = Date.parse(recipe.eaten_at ?? "");
  if (!Number.isFinite(eatenAt)) {
    return "";
  }
  const date = new Date(eatenAt);
  const how = recipe.eaten_how ? EATEN_HOW_LABEL[recipe.eaten_how] : "먹었어요";
  const first = `${date.getMonth() + 1}월 ${date.getDate()}일, ${how}`;
  const waited = daysBetween(recipe.created_at, eatenAt);
  if (waited === null || waited === 0) {
    return first;
  }
  return `${first}. 담고 ${describeDays(waited)} 만이에요.`;
}

function normalizeSearch(text: string): string {
  return text.replace(/\s+/g, "").toLowerCase();
}

export function MyCoursesView({
  variant = "page",
}: {
  /** home: 담은 레시피가 있는 사람의 첫 화면. page: 다른 화면에서 들어온 내 코스. */
  variant?: "home" | "page";
}) {
  const router = useRouter();
  const isHome = variant === "home";
  const [isAccountSheetOpen, setIsAccountSheetOpen] = useState(false);
  const [isNewSheetOpen, setIsNewSheetOpen] = useState(false);
  const [newSheetText, setNewSheetText] = useState("");
  const [searchText, setSearchText] = useState("");
  const { isExhausted } = useImportQuota();
  const [tab, setTab] = useState<"wish" | "eaten">("wish");
  const [accountErrorMessage, setAccountErrorMessage] = useState("");

  useEffect(() => {
    if (!isHome) {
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
  }, [isHome, router]);
  const { user, isReady } = useAuth();
  const userId = user?.id ?? null;
  const { recipesRevision } = useImportJobs();
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [pasteText, setPasteText] = useState<string | null>(null);
  const [pasteHint, setPasteHint] = useState("");

  // 숏츠나 인스타에서 본 순간 링크만 복사해 두고, 여기서 한 번 눌러 담는다.
  // 브라우저는 누르기 전에는 복사한 걸 읽게 해 주지 않아서, 저절로 뜨지 않고 버튼을 둔다.
  async function handlePasteWish() {
    setPasteHint("");
    try {
      const text = (await navigator.clipboard.readText()).trim();
      if (!text) {
        setPasteHint("복사한 게 없어요. 숏츠나 인스타에서 링크를 복사해 오세요.");
        return;
      }
      track("wish_paste_open", {});
      setPasteText(text);
    } catch {
      setPasteHint("붙여 넣기를 허용하면 바로 담을 수 있어요.");
    }
  }
  const [loadedUserId, setLoadedUserId] = useState<string | null>(null);

  useEffect(() => {
    if (!isReady || !userId) {
      return;
    }
    let active = true;
    fetchUserRecipes(userId)
      .then((list) => {
        if (active) {
          setRecipes(list);
          setLoadedUserId(userId);
        }
      })
      .catch((error) => {
        console.error("Failed to fetch recipes for courses:", error);
        if (active) {
          setLoadedUserId(userId);
        }
      });
    return () => {
      active = false;
    };
  }, [isReady, userId, recipesRevision]);

  const isLoading = !isReady || (Boolean(userId) && loadedUserId !== userId);
  const visibleRecipes = useMemo(() => (user ? recipes : []), [user, recipes]);
  const trimmedSearch = searchText.trim();
  // 먹고 싶은 것: 아직 꺼내지 않은 것, 최근에 담은 순서로.
  // 먹은 것: 꺼낸 것, 최근에 먹은 순서로.
  const filteredRecipes = useMemo(() => {
    const query = normalizeSearch(trimmedSearch);
    const list = visibleRecipes.filter((recipe) =>
      tab === "eaten" ? Boolean(recipe.eaten_at) : !recipe.eaten_at,
    );
    const at = (recipe: Recipe) =>
      Date.parse((tab === "eaten" ? recipe.eaten_at : recipe.created_at) ?? "") || 0;
    const sorted = list.sort((x, y) => at(y) - at(x));
    if (!query) {
      return sorted;
    }
    return sorted.filter((recipe) =>
      normalizeSearch(
        [
          recipe.name ?? "",
          recipe.wish_note ?? "",
          ...recipe.ingredients.map((item) => item.name),
        ].join(" "),
      ).includes(query),
    );
  }, [visibleRecipes, trimmedSearch, tab]);

  const wishCount = useMemo(
    () => visibleRecipes.filter((recipe) => !recipe.eaten_at).length,
    [visibleRecipes],
  );
  const eatenCount = visibleRecipes.length - wishCount;

  const isEmptyResult = filteredRecipes.length === 0;

  // 검색은 글자를 칠 때마다가 아니라, 1.5초 멈췄을 때 한 번 남긴다.
  const searchResultCount = filteredRecipes.length;
  useEffect(() => {
    if (!trimmedSearch) {
      return;
    }
    const timer = window.setTimeout(() => {
      track("search", { q: trimmedSearch, tab, results: searchResultCount });
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [trimmedSearch, tab, searchResultCount]);

  function openNewSheet(text: string) {
    setNewSheetText(text);
    setIsNewSheetOpen(true);
  }

  // 담은 레시피가 있는 홈에만 푸터를 둔다. 푸터가 + 버튼 자리 여백을 대신 가진다.
  const hasFooter = isHome && !isLoading && visibleRecipes.length > 0;

  return (
    <div className="flex flex-1 flex-col bg-band">
      <header className="px-4 pt-2">
        {isHome ? (
          <div className="flex h-14 items-center justify-between">
            <span
              className={`${fredoka.className} pl-1 text-[26px] leading-none font-semibold tracking-tight text-point`}
            >
              Palette Kitchen
            </span>
            <div className="flex items-center gap-1.5">
            <RemainingImportsBadge />
            <AccountButton
              onClick={() => {
                setAccountErrorMessage("");
                setIsAccountSheetOpen(true);
              }}
            />
            </div>
          </div>
        ) : (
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
        )}
        {hasFooter && (
          <div className="mt-1">
            <SaveAppBanner />
          </div>
        )}
      </header>

      {/* 색인 탭(ReciMe 모양): 고른 탭은 흰색이라 아래 흰 시트와 이어지고,
          아래 모서리는 바깥으로 둥글게 퍼진다. 안 고른 탭은 띠 색에 테두리만. */}
      <div className="mt-3 flex items-end">
        {(
          [
            ["wish", "먹고 싶은 것", wishCount],
            ["eaten", "먹은 것", eatenCount],
          ] as const
        ).map(([key, label, count], index) => {
          const isActive = tab === key;
          const flare = 14;
          return (
            <button
              key={key}
              type="button"
              onClick={() => {
                if (key !== tab) {
                  track("tab", { tab: key });
                }
                setTab(key);
              }}
              aria-pressed={isActive}
              className={`relative flex h-[46px] min-w-[96px] items-center justify-center rounded-t-[16px] px-5 text-[17px] font-medium tracking-[-0.01em] transition-colors ${
                isActive
                  ? "z-10 bg-background text-foreground shadow-[0_-1px_8px_rgba(70,50,20,0.06)]"
                  : "border border-b-0 border-line text-muted"
              }`}
            >
              {label}
              {!isLoading && (
                <span className="ml-1.5 text-[15px] text-muted">{count}</span>
              )}
              {isActive ? (
                <>
                  {index > 0 ? (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute bottom-0"
                      style={{
                        left: -flare,
                        width: flare,
                        height: flare,
                        background: `radial-gradient(circle at 0 0, transparent ${flare - 0.5}px, var(--background) ${flare}px)`,
                      }}
                    />
                  ) : null}
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute bottom-0"
                    style={{
                      right: -flare,
                      width: flare,
                      height: flare,
                      background: `radial-gradient(circle at 100% 0, transparent ${flare - 0.5}px, var(--background) ${flare}px)`,
                    }}
                  />
                </>
              ) : (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute bottom-0"
                  style={{
                    right: -(flare - 1),
                    width: flare,
                    height: flare,
                    background: `radial-gradient(circle at 100% 0, transparent ${flare - 1.5}px, var(--line) ${flare - 1}px, var(--line) ${flare - 0.25}px, var(--band) ${flare + 0.25}px)`,
                  }}
                />
              )}
            </button>
          );
        })}
      </div>

      <main
        className={`relative z-20 flex flex-1 flex-col bg-background px-4 pt-4 ${
          isHome && !hasFooter ? "pb-[calc(100px+env(safe-area-inset-bottom,0px))]" : "pb-12"
        }`}
      >

        {isLoading ? (
          <div className="grid grid-cols-2 gap-x-4 gap-y-7">
            {Array.from({ length: 4 }).map((_, index) => (
              <div key={index}>
                <div className="aspect-[6/7] w-full animate-pulse rounded-2xl bg-surface" />
                <div className="mt-2.5 h-4 w-2/3 animate-pulse rounded bg-surface" />
              </div>
            ))}
          </div>
        ) : visibleRecipes.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center pb-16 text-center">
            <p className="text-[15px] font-medium text-foreground">
              아직 담은 게 없어요
            </p>
            <Link
              href="/"
              className="mt-5 rounded-xl bg-point px-5 py-3 text-[15px] font-semibold text-white"
            >
              먹고 싶은 것 담기
            </Link>
          </div>
        ) : (
          <>
          <label className="mb-5 flex h-12 items-center gap-2.5 rounded-full border-[1.5px] border-line px-4 focus-within:border-hint">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              className="h-5 w-5 shrink-0 text-muted"
              aria-hidden="true"
            >
              <circle cx="11" cy="11" r="7" stroke="currentColor" strokeWidth="1.8" />
              <path d="M16.5 16.5L21 21" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
            <input
              type="search"
              value={searchText}
              onChange={(event) => setSearchText(event.target.value)}
              placeholder={tab === "eaten" ? "먹은 것 검색" : "먹고 싶은 것 검색"}
              enterKeyHint="search"
              className="min-w-0 flex-1 bg-transparent text-[17px] text-foreground placeholder:text-hint focus:outline-none [&::-webkit-search-cancel-button]:hidden"
            />
            {trimmedSearch && (
              <button
                type="button"
                onClick={() => setSearchText("")}
                aria-label="검색어 지우기"
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-surface text-muted"
              >
                <svg viewBox="0 0 24 24" fill="none" className="h-3.5 w-3.5" aria-hidden="true">
                  <path d="M7 7L17 17M17 7L7 17" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
                </svg>
              </button>
            )}
          </label>

          {isHome && tab === "wish" && !trimmedSearch && (
            <div className="mb-5">
              <button
                type="button"
                onClick={() => void handlePasteWish()}
                className="flex w-full items-center gap-3 rounded-2xl bg-band px-4 py-3.5 text-left active:opacity-80"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-background text-point-ink">
                  <svg viewBox="0 0 24 24" fill="none" className="h-[18px] w-[18px]" aria-hidden="true">
                    <path d="M9 4h6a1 1 0 0 1 1 1v1H8V5a1 1 0 0 1 1-1Z" stroke="currentColor" strokeWidth="1.8" />
                    <path d="M8 6H6.5A1.5 1.5 0 0 0 5 7.5v11A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5v-11A1.5 1.5 0 0 0 17.5 6H16" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                  </svg>
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-semibold text-foreground">복사한 링크 담기</span>
                  <span className="mt-0.5 block text-[13px] text-muted">숏츠나 인스타에서 본 걸 링크만 복사해 와요.</span>
                </span>
              </button>
              {pasteHint && <p className="mt-2 px-1 text-[13px] text-muted">{pasteHint}</p>}
            </div>
          )}

          {isEmptyResult && trimmedSearch ? (
            <div className="flex flex-col items-center pt-10 text-center">
              <p className="text-[17px] text-foreground">
                &lsquo;{trimmedSearch}&rsquo;은 아직 담지 않았어요
              </p>
              <button
                type="button"
                onClick={() => {
                  if (isExhausted) {
                    track("limit_blocked", { where: "search", q: trimmedSearch });
                    return;
                  }
                  track("search_import", { q: trimmedSearch });
                  openNewSheet(trimmedSearch);
                }}
                className={`mt-5 flex items-center gap-1.5 rounded-full px-5 py-3 text-[15px] font-semibold active:opacity-80 ${
                  isExhausted ? "bg-surface text-muted" : "bg-point text-white"
                }`}
              >
                <BoltIcon className="h-[16px] w-[16px]" muted={isExhausted} />
                찾아서 담기
              </button>
              {isExhausted && (
                <p className="mt-3 text-[13px] text-muted">{IMPORT_EXHAUSTED_MESSAGE}</p>
              )}
            </div>
          ) : isEmptyResult ? (
            <div className="flex flex-col items-center pt-12 text-center">
              <p className="text-[15px] leading-relaxed text-muted">
                {tab === "eaten"
                  ? "먹고 싶은 것을 꺼내 먹으면 여기에 모여요."
                  : "먹고 싶은 게 생기면 + 를 눌러 담아요."}
              </p>
            </div>
          ) : tab === "wish" ? (
          // 먹고 싶은 것: 사진이 먼저 보이게 두 줄 벽돌처럼 쌓는다. 칸 높이를 조금씩 달리해 메뉴판이 아니라 모아 둔 벽처럼 보이게.
          <ul className="columns-2 gap-3">
            {filteredRecipes.map((recipe, index) => (
              <li key={recipe.id} className="mb-6 break-inside-avoid">
                <Link
                  href={`/recipe/${recipe.id}`}
                  onClick={() => track("recipe_open", { from: "wish", recipe_id: recipe.id })}
                  className="group flex min-w-0 flex-col"
                >
                  <RecipeCover
                    recipe={recipe}
                    aspectClassName={WALL_ASPECTS[index % WALL_ASPECTS.length]}
                    roundedClassName="rounded-2xl"
                  />
                  <p className="mt-2.5 line-clamp-2 px-0.5 text-[16px] leading-snug font-semibold tracking-[-0.01em] text-foreground">
                    {recipe.name}
                  </p>
                  {recipe.wish_note ? (
                    <span className="mt-1.5 self-start rounded-full bg-point-light px-2.5 py-0.5 text-[12px] font-semibold text-point-ink">
                      {recipe.wish_note}
                    </span>
                  ) : (
                    <span className="mt-0.5 px-0.5 text-[13px] text-muted">
                      {formatSince(recipe.created_at)}
                    </span>
                  )}
                </Link>
              </li>
            ))}
          </ul>
          ) : (
          // 먹은 것: 꺼낸 날과 어떻게 먹었는지, 담고 얼마 만에 먹었는지만 조용히 보여 준다.
          <ul className="flex flex-col">
            {filteredRecipes.map((recipe) => (
              <li key={recipe.id}>
                <Link
                  href={`/recipe/${recipe.id}`}
                  onClick={() => track("recipe_open", { from: "eaten", recipe_id: recipe.id })}
                  className="flex items-center gap-3.5 py-2.5 active:opacity-70"
                >
                  <span className="w-16 shrink-0">
                    <RecipeCover
                      recipe={recipe}
                      aspectClassName="aspect-square"
                      roundedClassName="rounded-xl"
                      iconClassName="h-7 w-7"
                    />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[16px] font-semibold text-foreground">
                      {recipe.name}
                    </span>
                    <span className="mt-0.5 block text-[13px] leading-relaxed text-muted">
                      {formatEaten(recipe)}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          )}
          </>
        )}
      </main>

      {hasFooter && <AppFooter />}

      {isHome && !isNewSheetOpen && (
        <FloatingAddButton onClick={() => openNewSheet("")} />
      )}

      {isHome && isNewSheetOpen && (
        <TonightFunnel
          variant="sheet"
          initialText={newSheetText}
          autoStart={Boolean(newSheetText)}
          onClose={() => setIsNewSheetOpen(false)}
        />
      )}

      {pasteText !== null && (
        <PasteWishSheet text={pasteText} userId={userId} onClose={() => setPasteText(null)} />
      )}

      {isHome && (
        <AccountSheet
          isOpen={isAccountSheetOpen}
          onClose={() => setIsAccountSheetOpen(false)}
          errorMessage={accountErrorMessage}
          onErrorMessageChange={setAccountErrorMessage}
        />
      )}
    </div>
  );
}
