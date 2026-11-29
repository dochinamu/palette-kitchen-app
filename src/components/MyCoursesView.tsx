"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/AnonymousAuthProvider";
import { CourseSequence } from "@/components/CourseSequence";
import { useImportJobs } from "@/components/ImportJobsProvider";
import { RecipeCover } from "@/components/RecipeCover";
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
  const otherRecipes = useMemo(() => {
    const inCourse = new Set<string>();
    for (const tree of courseTrees) {
      for (const id of tree.recipeIds) {
        inCourse.add(id);
      }
    }
    return visibleRecipes.filter((recipe) => !inCourse.has(recipe.id));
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
          <div className="flex flex-col gap-3">
            {Array.from({ length: 3 }).map((_, index) => (
              <div key={index} className="h-16 w-full animate-pulse rounded-xl bg-surface" />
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
            {courseTrees.length > 0 && (
              <div className="flex flex-col gap-7">
                {courseTrees.map((tree) => (
                  <section key={tree.root.recipe.id} className="min-w-0">
                    <div className="flex items-baseline justify-between gap-3">
                      <h2 className="min-w-0 truncate text-[15px] font-bold tracking-tight text-foreground">
                        {tree.root.recipe.name} 코스
                      </h2>
                      <span className="shrink-0 text-[13px] text-muted">
                        {flattenCourseTree(tree).length}끼
                      </span>
                    </div>
                    <div className="mt-3">
                      <CourseSequence tree={tree} />
                    </div>
                  </section>
                ))}
              </div>
            )}

            {otherRecipes.length > 0 && (
              <section className={courseTrees.length > 0 ? "mt-10" : ""}>
                <h2 className="text-[15px] font-bold tracking-tight text-foreground">
                  담은 레시피
                </h2>
                <ul className="mt-3 divide-y divide-line">
                  {otherRecipes.map((recipe) => (
                    <li key={recipe.id}>
                      <Link
                        href={`/recipe/${recipe.id}`}
                        className="flex items-center gap-3 py-3"
                      >
                        <div className="w-16 shrink-0">
                          <RecipeCover
                            recipe={recipe}
                            aspectClassName="aspect-[4/3]"
                            roundedClassName="rounded-lg"
                          />
                        </div>
                        <p className="min-w-0 flex-1 truncate text-[15px] font-medium text-foreground">
                          {recipe.name}
                        </p>
                        <svg
                          viewBox="0 0 24 24"
                          fill="none"
                          xmlns="http://www.w3.org/2000/svg"
                          className="h-4 w-4 shrink-0 text-hint"
                          aria-hidden="true"
                        >
                          <path
                            d="M9 6L15 12L9 18"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </svg>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </>
        )}
      </main>
    </div>
  );
}
