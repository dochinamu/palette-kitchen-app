"use client";

import { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useAuth } from "@/components/AnonymousAuthProvider";
import { BowlIcon } from "@/components/BowlIcon";
import { ImportRecipeFlow } from "@/components/ImportRecipeFlow";
import { extractRecentFolders, fetchUserRecipes } from "@/lib/recipes";
import type { Recipe } from "@/types/recipe";

export function RecipeBookHome() {
  const { user, isReady } = useAuth();
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [loadedUserId, setLoadedUserId] = useState<string | null>(null);
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [activeFolder, setActiveFolder] = useState<string | null>(null);

  useEffect(() => {
    if (!isReady || !user) {
      return;
    }

    let active = true;
    fetchUserRecipes(user.id)
      .then((list) => {
        if (active) {
          setRecipes(list);
          setLoadedUserId(user.id);
        }
      })
      .catch((error) => {
        console.error("Failed to fetch recipes:", error);
        if (active) {
          setLoadedUserId(user.id);
        }
      });

    return () => {
      active = false;
    };
  }, [isReady, user]);

  const isLoading = !isReady || (Boolean(user) && loadedUserId !== user?.id);
  const visibleRecipes = useMemo(
    () => (user ? recipes : []),
    [user, recipes],
  );

  const folders = useMemo(
    () => extractRecentFolders(visibleRecipes),
    [visibleRecipes],
  );

  const selectedFolder =
    activeFolder && folders.includes(activeFolder) ? activeFolder : null;

  const displayedRecipes = useMemo(() => {
    if (!selectedFolder) {
      return visibleRecipes;
    }
    return visibleRecipes.filter((recipe) => recipe.folder === selectedFolder);
  }, [visibleRecipes, selectedFolder]);

  const videoIdCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const recipe of visibleRecipes) {
      if (recipe.video_id) {
        counts.set(recipe.video_id, (counts.get(recipe.video_id) ?? 0) + 1);
      }
    }
    return counts;
  }, [visibleRecipes]);

  return (
    <div className="relative flex flex-1 flex-col bg-background">
      <header className="px-5 pt-7 pb-5">
        <p className="text-sm font-bold tracking-tight text-tomato">
          Palette Kitchen
        </p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight text-foreground">
          레시피북
        </h1>

        {!isLoading && folders.length > 0 && (
          <div className="no-scrollbar mt-4 flex items-center gap-2 overflow-x-auto pb-0.5">
            <button
              type="button"
              onClick={() => setActiveFolder(null)}
              className={`shrink-0 rounded-full border px-3.5 py-1.5 text-xs transition-colors ${
                selectedFolder === null
                  ? "border-tomato bg-tomato font-semibold text-white"
                  : "border-line bg-background font-medium text-foreground"
              }`}
            >
              전체
            </button>

            {folders.map((folder) => {
              const isSelected = selectedFolder === folder;
              return (
                <button
                  key={folder}
                  type="button"
                  onClick={() => setActiveFolder(folder)}
                  className={`shrink-0 rounded-full border px-3.5 py-1.5 text-xs transition-colors ${
                    isSelected
                      ? "border-tomato bg-tomato font-semibold text-white"
                      : "border-line bg-background font-medium text-foreground"
                  }`}
                >
                  {folder}
                </button>
              );
            })}
          </div>
        )}
      </header>

      <main className="flex flex-1 flex-col px-5 pb-28">
        {isLoading ? (
          <div className="grid grid-cols-2 gap-x-3.5 gap-y-5">
            {Array.from({ length: 4 }).map((_, index) => (
              <div key={index} className="flex flex-col">
                <div className="aspect-[4/3] w-full animate-pulse rounded-xl bg-placeholder" />
                <div className="mt-2 h-4 w-3/4 animate-pulse rounded bg-placeholder" />
              </div>
            ))}
          </div>
        ) : displayedRecipes.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center pb-16 text-center">
            <p className="text-[15px] font-medium text-foreground">
              저장한 레시피가 아직 없어요
            </p>
            <p className="mt-1.5 text-sm text-muted">
              + 버튼을 눌러 유튜브 링크를 넣어 보세요
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-x-3.5 gap-y-5">
            {displayedRecipes.map((recipe) => {
              const photoUrl = recipe.photo_url?.trim() || null;
              const youtubeThumbnailUrl =
                !photoUrl &&
                recipe.video_id &&
                videoIdCounts.get(recipe.video_id) === 1
                  ? `https://i.ytimg.com/vi/${recipe.video_id}/hqdefault.jpg`
                  : null;
              const cardImageUrl = photoUrl ?? youtubeThumbnailUrl;

              return (
                <Link
                  key={recipe.id}
                  href={`/recipe/${recipe.id}`}
                  className="group flex min-w-0 flex-col"
                >
                  <div
                    className={`relative aspect-[4/3] w-full overflow-hidden rounded-xl border border-line ${
                      cardImageUrl
                        ? "bg-placeholder"
                        : "flex items-center justify-center bg-tomato-light"
                    }`}
                  >
                    {cardImageUrl ? (
                      <Image
                        src={cardImageUrl}
                        alt={recipe.name ?? ""}
                        fill
                        unoptimized
                        className="object-cover transition-transform duration-200 group-hover:scale-[1.02]"
                      />
                    ) : (
                      <BowlIcon className="h-11 w-11 text-tomato" />
                    )}
                  </div>
                  <p className="mt-2 line-clamp-2 break-words text-sm font-medium leading-snug text-foreground">
                    {recipe.name}
                  </p>
                </Link>
              );
            })}
          </div>
        )}
      </main>

      <button
        type="button"
        onClick={() => setIsImportOpen(true)}
        aria-label="레시피 가져오기"
        className="fixed bottom-6 left-1/2 z-20 flex h-14 w-14 -translate-x-1/2 items-center justify-center rounded-full bg-tomato text-white shadow-[0_6px_18px_rgba(217,72,61,0.32)] transition-transform active:scale-95"
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="h-6 w-6"
          aria-hidden="true"
        >
          <path
            d="M12 5V19M5 12H19"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
        </svg>
      </button>

      <ImportRecipeFlow
        isOpen={isImportOpen}
        existingRecipes={visibleRecipes}
        onClose={() => setIsImportOpen(false)}
        onSaved={(saved) => {
          setRecipes((prev) => [...[...saved].reverse(), ...prev]);
        }}
      />
    </div>
  );
}
