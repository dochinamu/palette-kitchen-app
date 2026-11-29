"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { fredoka } from "@/app/fonts";
import { AccountSheet } from "@/components/AccountSheet";
import { useAuth } from "@/components/AnonymousAuthProvider";
import { FloatingAddButton } from "@/components/FloatingAddButton";
import { FolderCover } from "@/components/FolderCover";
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
import type { Recipe } from "@/types/recipe";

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
        images: playlist.flatMap((item) => {
          const url = getPlaylistItemImage(item);
          return url ? [{ url, alt: getPlaylistItemName(item) }] : [];
        }),
        count: playlist.length,
        at,
      });
    }
    return cards.sort((x, y) => y.at - x.at);
  }, [visibleRecipes, courseTrees]);

  return (
    <div className="flex flex-1 flex-col bg-band">
      <header className="px-4 pt-2">
        {isHome ? (
          <div className="flex h-14 items-center justify-between">
            <span
              className={`${fredoka.className} pl-1 text-[22px] leading-none font-semibold tracking-tight text-point`}
            >
              Palette Kitchen
            </span>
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

      {/* 색인 탭: 흰 탭이 아래 흰 시트와 이어진다. 탭 오른쪽 아래는 안으로 굽은 모서리. */}
      <div className="mt-3 flex items-end">
        <h1 className="rounded-t-[24px] bg-background px-6 pt-4 pb-2 text-[19px] font-medium tracking-[-0.01em] text-foreground">
          전체
        </h1>
        <div className="relative h-6 w-6 bg-background" aria-hidden="true">
          <div className="absolute inset-0 rounded-bl-[24px] bg-band" />
        </div>
      </div>

      <main
        className={`flex flex-1 flex-col rounded-tr-[28px] bg-background px-5 pt-4 ${
          isHome ? "pb-[calc(100px+env(safe-area-inset-bottom,0px))]" : "pb-12"
        }`}
      >

        {isLoading ? (
          <div className="grid grid-cols-2 gap-x-3.5 gap-y-6">
            {Array.from({ length: 4 }).map((_, index) => (
              <div key={index}>
                <div className="aspect-square w-full animate-pulse rounded-2xl bg-surface" />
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
          <ul className="grid grid-cols-2 gap-x-3.5 gap-y-6">
            {courseCards.map((card) => (
              <li key={card.id} className="min-w-0">
                <Link
                  href={card.count > 1 ? `/course/${card.id}` : `/recipe/${card.id}`}
                  className="group flex min-w-0 flex-col"
                >
                  <FolderCover imageUrls={card.images} />
                  <p className="mt-3 line-clamp-2 text-[17px] leading-snug font-medium tracking-[-0.01em] text-foreground">
                    {card.title}
                  </p>
                  {card.count > 1 && (
                    <p className="mt-0.5 text-[15px] text-muted">
                      {card.count}끼 코스
                    </p>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </main>

      {isHome && !isNewSheetOpen && (
        <FloatingAddButton onClick={() => setIsNewSheetOpen(true)} />
      )}

      {isHome && isNewSheetOpen && (
        <TonightFunnel variant="sheet" onClose={() => setIsNewSheetOpen(false)} />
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
