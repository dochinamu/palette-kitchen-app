"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useAuth } from "@/components/AnonymousAuthProvider";
import { useImportJobs } from "@/components/ImportJobsProvider";
import { RecipeCover } from "@/components/RecipeCover";
import { findCourseTreeForRecipe, flattenCourseTree } from "@/lib/course-tree";
import { navigateBackOrFallback } from "@/lib/navigation-history";
import { fetchUserRecipes } from "@/lib/recipes";
import type { Recipe } from "@/types/recipe";

/** 한 코스에 들어 있는 끼니를 차례대로 보여 준다. */
export function CourseView() {
  const params = useParams<{ id: string }>();
  const courseId = typeof params?.id === "string" ? params.id : "";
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
        console.error("Failed to fetch recipes for course:", error);
        if (active) {
          setLoadedUserId(userId);
        }
      });
    return () => {
      active = false;
    };
  }, [isReady, userId, recipesRevision]);

  const isLoading = !isReady || (Boolean(userId) && loadedUserId !== userId);
  const meals = useMemo(() => {
    const tree = findCourseTreeForRecipe(user ? recipes : [], courseId);
    return tree ? flattenCourseTree(tree) : [];
  }, [user, recipes, courseId]);
  const rootName = meals[0]?.recipe.name ?? "";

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
        {rootName && (
          <div className="mt-2 px-1">
            <h1 className="text-[24px] leading-snug font-bold tracking-[-0.02em] text-foreground">
              {rootName} 코스
            </h1>
            <p className="mt-1 text-sm text-muted">{meals.length}끼</p>
          </div>
        )}
      </header>

      <main className="flex flex-1 flex-col rounded-t-[28px] bg-background px-5 pt-6 pb-12">
        {isLoading ? (
          <div className="flex flex-col gap-6">
            {Array.from({ length: 3 }).map((_, index) => (
              <div key={index}>
                <div className="aspect-[16/10] w-full animate-pulse rounded-2xl bg-surface" />
                <div className="mt-3 h-4 w-1/2 animate-pulse rounded bg-surface" />
              </div>
            ))}
          </div>
        ) : meals.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center pb-16 text-center">
            <p className="text-[15px] font-medium text-foreground">
              이 코스를 찾지 못했어요
            </p>
            <Link
              href="/"
              className="mt-5 rounded-xl bg-surface px-5 py-3 text-[15px] font-semibold text-foreground"
            >
              내 코스로 가기
            </Link>
          </div>
        ) : (
          <ol className="flex flex-col gap-7">
            {meals.map((meal) => (
              <li key={meal.recipe.id}>
                <Link href={`/recipe/${meal.recipe.id}`} className="group block">
                  <RecipeCover
                    recipe={meal.recipe}
                    aspectClassName="aspect-[16/10]"
                    roundedClassName="rounded-2xl"
                  />
                  <div className="mt-3 flex items-baseline gap-2">
                    <span className="shrink-0 text-sm font-bold text-point">
                      {meal.mealNumber}끼
                    </span>
                    <p className="min-w-0 truncate text-[17px] font-bold tracking-[-0.01em] text-foreground">
                      {meal.recipe.name}
                    </p>
                  </div>
                  {meal.mealNumber > 1 && meal.sharedIngredients.length > 0 && (
                    <p className="mt-1 truncate text-[13px] text-muted">
                      이어 쓰는 재료 {meal.sharedIngredients.join(", ")}
                    </p>
                  )}
                </Link>
              </li>
            ))}
          </ol>
        )}
      </main>
    </div>
  );
}
