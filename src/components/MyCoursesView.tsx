"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/AnonymousAuthProvider";
import { FolderCover } from "@/components/FolderCover";
import { useImportJobs } from "@/components/ImportJobsProvider";
import { buildCourseTrees, flattenCourseTree } from "@/lib/course-tree";
import { navigateBackOrFallback } from "@/lib/navigation-history";
import { fetchUserRecipes } from "@/lib/recipes";
import type { Recipe } from "@/types/recipe";

export function MyCoursesView() {
  const router = useRouter();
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
  // 첫 끼마다 카드 하나. 이어 먹은 끼니가 있으면 같은 카드 안에 사진으로 모인다.
  const courseCards = useMemo(() => {
    const inCourse = new Set<string>();
    const cards: { id: string; title: string; meals: Recipe[]; at: number }[] = [];
    for (const tree of courseTrees) {
      for (const id of tree.recipeIds) {
        inCourse.add(id);
      }
      cards.push({
        id: tree.root.recipe.id,
        title: tree.root.recipe.name ?? "",
        meals: flattenCourseTree(tree).map((meal) => meal.recipe),
        at: tree.latestActivityAt,
      });
    }
    for (const recipe of visibleRecipes) {
      if (inCourse.has(recipe.id)) {
        continue;
      }
      const at = Date.parse(recipe.created_at ?? "");
      cards.push({
        id: recipe.id,
        title: recipe.name ?? "",
        meals: [recipe],
        at: Number.isFinite(at) ? at : 0,
      });
    }
    return cards.sort((a, b) => b.at - a.at);
  }, [visibleRecipes, courseTrees]);

  return (
    <div className="flex flex-1 flex-col bg-band">
      <header className="px-4 pt-2 pb-3">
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
        <h1 className="mt-2 px-1 text-[24px] font-bold tracking-[-0.02em] text-foreground">
          내 코스
        </h1>
      </header>

      <main className="flex flex-1 flex-col rounded-t-[28px] bg-background px-5 pt-6 pb-12">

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
                <Link href={`/recipe/${card.id}`} className="group flex min-w-0 flex-col">
                  <FolderCover recipes={card.meals} />
                  <p className="mt-2.5 line-clamp-2 text-[15px] leading-snug font-bold text-foreground">
                    {card.title}
                  </p>
                  {card.meals.length > 1 && (
                    <p className="mt-0.5 text-[13px] text-muted">
                      {card.meals.length}끼 코스
                    </p>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </main>
    </div>
  );
}
