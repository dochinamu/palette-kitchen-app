"use client";

import { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useAuth } from "@/components/AnonymousAuthProvider";
import { BoltIcon } from "@/components/BoltIcon";
import { BowlIcon } from "@/components/BowlIcon";
import {
  getCourseCardJobKey,
  useImportJobs,
} from "@/components/ImportJobsProvider";
import {
  IMPORT_EXHAUSTED_MESSAGE,
  useImportQuota,
} from "@/components/ImportQuotaProvider";
import {
  buildCoursePlaylist,
  getPlaylistItemImage,
  getPlaylistItemName,
  type CoursePlaylistItem,
} from "@/lib/course-playlist";
import { navigateBackOrFallback } from "@/lib/navigation-history";
import { fetchUserRecipes } from "@/lib/recipes";
import { track } from "@/lib/track";
import type { Recipe } from "@/types/recipe";

/** 한 코스에 들어 있는 끼니를 차례대로 보여 준다. */
export function CourseView() {
  const params = useParams<{ id: string }>();
  const courseId = typeof params?.id === "string" ? params.id : "";
  const router = useRouter();
  const { user, isReady } = useAuth();
  const userId = user?.id ?? null;
  const { recipesRevision, courseCardJobs, startCourseCardJob } = useImportJobs();
  const [openingKey, setOpeningKey] = useState<string | null>(null);
  const { isExhausted } = useImportQuota();
  const [limitNotice, setLimitNotice] = useState(false);

  useEffect(() => {
    if (!limitNotice) {
      return;
    }
    const timer = window.setTimeout(() => setLimitNotice(false), 3000);
    return () => window.clearTimeout(timer);
  }, [limitNotice]);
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
  const meals = useMemo(
    () => buildCoursePlaylist(user ? recipes : [], courseId),
    [user, recipes, courseId],
  );
  const rootName = meals[0] ? getPlaylistItemName(meals[0]) : "";
  // 코스(번호와 끼니 수)에는 담은 끼니만. 찾아 둔 다음 끼니는 아래 "이어 먹을 메뉴"에 따로.
  const savedMeals = meals.filter((meal) => meal.kind === "saved");
  const suggestions = meals.filter((meal) => meal.kind === "suggestion");

  function getJob(item: CoursePlaylistItem) {
    if (item.kind !== "suggestion") {
      return null;
    }
    return (
      courseCardJobs[getCourseCardJobKey(item.parent.id, item.menu.video.url)] ??
      null
    );
  }

  // 찾아 둔 다음 끼니를 눌렀으면, 다 읽어서 담기는 대로 그 레시피를 연다.
  const openingJob = openingKey ? courseCardJobs[openingKey] : undefined;
  useEffect(() => {
    if (openingJob?.status !== "saved" || !openingJob.savedRecipeId) {
      return;
    }
    const savedId = openingJob.savedRecipeId;
    queueMicrotask(() => {
      setOpeningKey(null);
      router.push(`/recipe/${savedId}`);
    });
  }, [openingJob, router]);

  function handleOpenSuggestion(item: CoursePlaylistItem) {
    if (item.kind !== "suggestion") {
      return;
    }
    const key = getCourseCardJobKey(item.parent.id, item.menu.video.url);
    const job = courseCardJobs[key];
    const alreadyStarted = job?.status === "saved" || job?.status === "reading";
    if (isExhausted && !alreadyStarted) {
      track("limit_blocked", { where: "next_meal", menu: item.menu.name });
      setLimitNotice(true);
      return;
    }
    track("next_meal_pick", { menu: item.menu.name, parent_id: item.parent.id });
    if (job?.status === "saved" && job.savedRecipeId) {
      router.push(`/recipe/${job.savedRecipeId}`);
      return;
    }
    setOpeningKey(key);
    if (job?.status === "reading") {
      return;
    }
    startCourseCardJob({
      recipeId: item.parent.id,
      folderId: item.parent.folder_id ?? null,
      menuName: item.menu.name,
      videoUrl: item.menu.video.url,
      videoId: item.menu.video.video_id,
    });
  }

  function renderMeal(meal: CoursePlaylistItem) {
    const imageUrl = getPlaylistItemImage(meal);
    const name = getPlaylistItemName(meal);
    const shared =
      meal.kind === "saved"
        ? meal.sharedIngredients
        : meal.menu.reused_ingredients;
    const job = getJob(meal);
    const isReading = job?.status === "reading";
    const errorText = job?.status === "error" ? job.errorMessage : "";

    const body = (
      <div className="flex items-center gap-3.5 py-3">
        <span className="w-5 shrink-0 text-center text-[15px] font-medium text-point-ink">
          {meal.kind === "saved" ? meal.mealNumber : ""}
        </span>
        <div className="relative aspect-video w-[120px] shrink-0 overflow-hidden rounded-xl bg-surface">
          {imageUrl ? (
            <Image
              src={imageUrl}
              alt=""
              fill
              unoptimized
              sizes="120px"
              className="object-cover"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center">
              <BowlIcon className="h-7 w-7 text-hint" />
            </div>
          )}
        </div>
        <div className="min-w-0 flex-1">
          <p className="line-clamp-2 text-[16px] leading-snug font-medium text-foreground">
            {name}
          </p>
          {isReading ? (
            <p className="mt-1 text-[13px] text-point-ink">레시피를 읽고 있어요</p>
          ) : errorText ? (
            <p className="mt-1 line-clamp-2 text-[13px] text-danger">{errorText}</p>
          ) : meal.mealNumber > 1 && shared.length > 0 ? (
            <p className="mt-1 truncate text-[13px] text-muted">
              이어 쓰는 재료 {shared.join(", ")}
            </p>
          ) : null}
        </div>
        {meal.kind === "suggestion" && !isReading && (
          <span
            className={`flex shrink-0 items-center gap-1 rounded-full py-1.5 pr-3 pl-2.5 text-[13px] font-medium ${
              isExhausted ? "bg-surface text-muted" : "bg-point-light text-foreground"
            }`}
          >
            <BoltIcon className="h-[14px] w-[14px]" muted={isExhausted} />
            담기
          </span>
        )}
      </div>
    );

    return (
      <li key={meal.key} className="border-b border-line last:border-b-0">
        {meal.kind === "saved" ? (
          <Link href={`/recipe/${meal.recipe.id}`} className="block active:opacity-70">
            {body}
          </Link>
        ) : (
          <button
            type="button"
            onClick={() => handleOpenSuggestion(meal)}
            disabled={isReading}
            className="block w-full text-left active:opacity-70"
          >
            {body}
          </button>
        )}
      </li>
    );
  }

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
            <h1 className="text-[24px] leading-snug font-semibold tracking-[-0.02em] text-foreground">
              {rootName} 코스
            </h1>
            <p className="mt-1 text-[15px] text-muted">{savedMeals.length}끼</p>
          </div>
        )}
      </header>

      <main className="flex flex-1 flex-col rounded-t-[28px] bg-background px-5 pt-6 pb-12">
        {isLoading ? (
          <div className="flex flex-col gap-6">
            {Array.from({ length: 3 }).map((_, index) => (
              <div key={index}>
                <div className="h-[68px] w-full animate-pulse rounded-xl bg-surface" />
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
          <>
            <ol className="flex flex-col">{savedMeals.map(renderMeal)}</ol>
            {suggestions.length > 0 && (
              <section className="mt-9">
                <h2 className="text-[17px] font-semibold tracking-[-0.01em] text-foreground">
                  이어 먹을 메뉴
                </h2>
                <p
                  className={`mt-1 text-[13px] ${limitNotice ? "text-danger" : "text-muted"}`}
                >
                  {limitNotice
                    ? IMPORT_EXHAUSTED_MESSAGE
                    : "담기를 누르면 레시피를 읽어서 코스에 담아요. 번개 하나를 써요."}
                </p>
                <ul className="mt-2 flex flex-col">{suggestions.map(renderMeal)}</ul>
              </section>
            )}
          </>
        )}
      </main>
    </div>
  );
}
