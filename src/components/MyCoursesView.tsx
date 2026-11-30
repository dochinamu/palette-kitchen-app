"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { fredoka } from "@/app/fonts";
import { AccountSheet } from "@/components/AccountSheet";
import { useAuth } from "@/components/AnonymousAuthProvider";
import { FloatingAddButton } from "@/components/FloatingAddButton";
import { FolderCover } from "@/components/FolderCover";
import { BoltIcon } from "@/components/BoltIcon";
import {
  IMPORT_EXHAUSTED_MESSAGE,
  useImportQuota,
} from "@/components/ImportQuotaProvider";
import { RecipeCover } from "@/components/RecipeCover";
import { RemainingImportsBadge } from "@/components/RemainingImportsBadge";
import { TonightFunnel } from "@/components/TonightFunnel";
import { useImportJobs } from "@/components/ImportJobsProvider";
import {
  buildCoursePlaylist,
  getPlaylistItemImage,
  getPlaylistItemName,
} from "@/lib/course-playlist";
import { buildCourseTrees } from "@/lib/course-tree";
import { navigateBackOrFallback } from "@/lib/navigation-history";
import { parseOAuthErrorFromUrl } from "@/lib/oauth-error";
import { fetchUserRecipes } from "@/lib/recipes";
import { track } from "@/lib/track";
import type { Recipe } from "@/types/recipe";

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
  const [tab, setTab] = useState<"all" | "course">("all");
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
  const courseTrees = useMemo(
    () => buildCourseTrees(visibleRecipes),
    [visibleRecipes],
  );
  // 첫 끼마다 카드 하나. 담아 둔 끼니와 이어 먹기로 찾아 둔 다음 끼니 사진이 같은 카드에 모인다.
  const courseCards = useMemo(() => {
    const nonRootIds = new Set<string>();
    for (const tree of courseTrees) {
      for (const id of tree.recipeIds) {
        if (id !== tree.root.recipe.id) {
          nonRootIds.add(id);
        }
      }
    }
    const cards: {
      id: string;
      title: string;
      images: { url: string; alt: string }[];
      count: number;
      at: number;
      searchText: string;
    }[] = [];
    for (const root of visibleRecipes) {
      if (nonRootIds.has(root.id)) {
        continue;
      }
      const playlist = buildCoursePlaylist(visibleRecipes, root.id);
      let at = 0;
      for (const item of playlist) {
        if (item.kind === "saved") {
          const created = Date.parse(item.recipe.created_at ?? "");
          if (Number.isFinite(created) && created > at) {
            at = created;
          }
        }
      }
      cards.push({
        id: root.id,
        title: root.name ?? "",
        // 카드 사진과 끼니 수는 담은 끼니만. 찾아 둔 다음 끼니는 코스 화면에서 따로 보여 준다.
        images: playlist.flatMap((item) => {
          if (item.kind !== "saved") {
            return [];
          }
          const url = getPlaylistItemImage(item);
          return url ? [{ url, alt: getPlaylistItemName(item) }] : [];
        }),
        count: playlist.filter((item) => item.kind === "saved").length,
        at,
        // 코스 안 레시피 이름, 재료, 찾아 둔 다음 끼니 이름으로 찾을 수 있게 모아 둔다.
        searchText: normalizeSearch(
          playlist
            .map((item) =>
              item.kind === "saved"
                ? [
                    item.recipe.name ?? "",
                    ...item.recipe.ingredients.map((ingredient) => ingredient.name),
                  ].join(" ")
                : item.menu.name,
            )
            .join(" "),
        ),
      });
    }
    return cards.sort((x, y) => y.at - x.at);
  }, [visibleRecipes, courseTrees]);

  const trimmedSearch = searchText.trim();
  const filteredCards = useMemo(() => {
    const query = normalizeSearch(trimmedSearch);
    if (!query) {
      return courseCards;
    }
    return courseCards.filter((card) => card.searchText.includes(query));
  }, [courseCards, trimmedSearch]);

  // 전체 탭: 담은 레시피를 하나씩, 최근에 담은 순서로.
  const filteredRecipes = useMemo(() => {
    const query = normalizeSearch(trimmedSearch);
    const sorted = [...visibleRecipes].sort(
      (x, y) => Date.parse(y.created_at ?? "") - Date.parse(x.created_at ?? ""),
    );
    if (!query) {
      return sorted;
    }
    return sorted.filter((recipe) =>
      normalizeSearch(
        [recipe.name ?? "", ...recipe.ingredients.map((item) => item.name)].join(" "),
      ).includes(query),
    );
  }, [visibleRecipes, trimmedSearch]);

  const isEmptyResult =
    tab === "all" ? filteredRecipes.length === 0 : filteredCards.length === 0;

  // 검색은 글자를 칠 때마다가 아니라, 1.5초 멈췄을 때 한 번 남긴다.
  const searchResultCount = tab === "all" ? filteredRecipes.length : filteredCards.length;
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
            <button
              type="button"
              onClick={() => {
                setAccountErrorMessage("");
                setIsAccountSheetOpen(true);
              }}
              aria-label="계정"
              className="flex h-10 w-10 items-center justify-center rounded-full text-foreground active:bg-surface"
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
                className="h-[22px] w-[22px]"
                aria-hidden="true"
              >
                <circle cx="12" cy="8.5" r="3.5" stroke="currentColor" strokeWidth="1.8" />
                <path
                  d="M5.5 19C6.8 15.9 9.2 14.5 12 14.5C14.8 14.5 17.2 15.9 18.5 19"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                />
              </svg>
            </button>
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
      </header>

      {/* 색인 탭(ReciMe 모양): 고른 탭은 흰색이라 아래 흰 시트와 이어지고,
          아래 모서리는 바깥으로 둥글게 퍼진다. 안 고른 탭은 띠 색에 테두리만. */}
      <div className="mt-3 flex items-end">
        {(
          [
            ["all", "전체"],
            ["course", "코스"],
          ] as const
        ).map(([key, label], index) => {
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
              className={`relative flex h-[46px] min-w-[96px] items-center justify-center rounded-t-[16px] px-6 text-[18px] font-medium tracking-[-0.01em] transition-colors ${
                isActive
                  ? "z-10 bg-background text-foreground shadow-[0_-1px_8px_rgba(70,50,20,0.06)]"
                  : "border border-b-0 border-line text-muted"
              }`}
            >
              {label}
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
          isHome ? "pb-[calc(100px+env(safe-area-inset-bottom,0px))]" : "pb-12"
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
              아직 담은 레시피가 없어요
            </p>
            <Link
              href="/"
              className="mt-5 rounded-xl bg-point px-5 py-3 text-[15px] font-semibold text-white"
            >
              오늘 저녁 메뉴 고르기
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
              placeholder="레시피나 재료 검색"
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

          {isEmptyResult && trimmedSearch ? (
            <div className="flex flex-col items-center pt-10 text-center">
              <p className="text-[17px] text-foreground">
                &lsquo;{trimmedSearch}&rsquo; 레시피는 아직 담지 않았어요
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
                영상에서 찾아 담기
              </button>
              {isExhausted && (
                <p className="mt-3 text-[13px] text-muted">{IMPORT_EXHAUSTED_MESSAGE}</p>
              )}
            </div>
          ) : tab === "all" ? (
          <ul className="grid grid-cols-2 gap-x-4 gap-y-7">
            {filteredRecipes.map((recipe) => (
              <li key={recipe.id} className="min-w-0">
                <Link
                  href={`/recipe/${recipe.id}`}
                  onClick={() => track("recipe_open", { from: "all", recipe_id: recipe.id })}
                  className="group flex min-w-0 flex-col"
                >
                  <RecipeCover
                    recipe={recipe}
                    aspectClassName="aspect-[6/7]"
                    roundedClassName="rounded-2xl"
                  />
                  <p className="mt-3 line-clamp-2 text-[18px] leading-snug font-medium tracking-[-0.01em] text-foreground">
                    {recipe.name}
                  </p>
                </Link>
              </li>
            ))}
          </ul>
          ) : (
          <ul className="grid grid-cols-2 gap-x-4 gap-y-7">
            {filteredCards.map((card) => (
              <li key={card.id} className="min-w-0">
                <Link
                  href={card.count > 1 ? `/course/${card.id}` : `/recipe/${card.id}`}
                  onClick={() =>
                    card.count > 1
                      ? track("course_open", { from: "home", course_id: card.id })
                      : track("recipe_open", { from: "course", recipe_id: card.id })
                  }
                  className="group flex min-w-0 flex-col"
                >
                  <FolderCover imageUrls={card.images} aspectClassName="aspect-[6/7]" />
                  <p className="mt-3 line-clamp-2 text-[18px] leading-snug font-medium tracking-[-0.01em] text-foreground">
                    {card.title}
                  </p>
                  <p className="mt-0.5 text-[17px] text-muted">
                    {card.count > 1 ? `${card.count}끼 코스` : "한 끼"}
                  </p>
                </Link>
              </li>
            ))}
          </ul>
          )}
          </>
        )}
      </main>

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
