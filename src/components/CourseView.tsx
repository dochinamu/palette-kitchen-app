"use client";

import { useEffect, useMemo, useRef, useState } from "react";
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
import { navigateBackOrFallback, navigateToOrBack } from "@/lib/navigation-history";
import { fetchUserRecipes, updateRecipeCourseSaved } from "@/lib/recipes";
import { track } from "@/lib/track";
import {
  COURSE_MENU_LEVEL_LABEL,
  COURSE_MENU_LEVELS,
  type CourseSavedMenu,
  type Recipe,
} from "@/types/recipe";

// 장 볼 재료 목록에서 뺄 기본 양념. 이름에 들어 있으면 뺀다(진간장, 꽃소금 등). 물과 밥은 이름이 같을 때만.
const BASIC_CONTAINS = ["소금", "설탕", "간장", "식용유", "참기름", "후추", "고춧가루", "다진마늘"];
const BASIC_EXACT = ["물", "밥"];

function normalizeIngredient(name: string): string {
  return name.replace(/\(.*?\)/g, "").replace(/\s+/g, "").trim();
}

function isBasicSeasoning(name: string): boolean {
  const key = normalizeIngredient(name);
  return BASIC_EXACT.includes(key) || BASIC_CONTAINS.some((basic) => key.includes(basic));
}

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
  // 코스(번호와 끼니 수)에는 담은 끼니만. 찾아 둔 다음 끼니는 아래 "다음엔 뭐 먹을까요?"에 따로.
  const savedMeals = meals.filter((meal) => meal.kind === "saved");
  // 다음 끼니는 바꾸는 정도(거의 그대로, 살짝 다르게, 완전 새롭게) 순서로. 칸이 없는 예전 코스는 뒤에 그대로.
  const suggestions = meals
    .filter((meal) => meal.kind === "suggestion")
    .map((meal, index) => ({ meal, index }))
    .sort((a, b) => {
      const rank = (item: CoursePlaylistItem) =>
        item.kind === "suggestion" && item.menu.level
          ? COURSE_MENU_LEVELS.indexOf(item.menu.level)
          : COURSE_MENU_LEVELS.length;
      return rank(a.meal) - rank(b.meal) || a.index - b.index;
    })
    .map(({ meal }) => meal);

  const rootRecipe = meals[0]?.kind === "saved" ? meals[0].recipe : null;
  const savedMenuIds = useMemo(
    () => new Set((rootRecipe?.course_saved_menus ?? []).map((menu) => menu.video_id)),
    [rootRecipe],
  );
  // 고른 다음 끼니(영상 id). 처음엔 아무것도 안 고른 채로 시작하고, 이미 정해 둔 코스면 그대로 보여 준다.
  const [pickedOverride, setPickedOverride] = useState<Set<string> | null>(null);
  const picked = pickedOverride ?? savedMenuIds;
  const [isSavingCourse, setIsSavingCourse] = useState(false);
  const [saveCourseError, setSaveCourseError] = useState("");
  const isPickSaved =
    savedMenuIds.size > 0 &&
    picked.size === savedMenuIds.size &&
    [...picked].every((id) => savedMenuIds.has(id));

  function togglePick(videoId: string) {
    setSaveCourseError("");
    if (!picked.has(videoId)) {
      const meal = suggestions.find(
        (item) => item.kind === "suggestion" && item.menu.video.video_id === videoId,
      );
      if (meal?.kind === "suggestion") {
        track("next_meal_check", {
          course_id: courseId,
          menu: meal.menu.name,
          level: meal.menu.level ?? "none",
        });
      }
    }
    setPickedOverride((prev) => {
      const next = new Set(prev ?? savedMenuIds);
      if (next.has(videoId)) {
        next.delete(videoId);
      } else {
        next.add(videoId);
      }
      return next;
    });
  }

  // 이 코스에 필요한 재료: 담은 끼니의 재료와 고른 다음 끼니에 더 필요한 재료. 기본 양념은 뺀다.
  const shoppingList = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    const add = (name: string) => {
      const key = normalizeIngredient(name);
      if (!key || seen.has(key) || isBasicSeasoning(name)) {
        return;
      }
      seen.add(key);
      list.push(name.trim());
    };
    for (const meal of savedMeals) {
      if (meal.kind === "saved") {
        meal.recipe.ingredients.forEach((ingredient) => add(ingredient.name));
      }
    }
    for (const meal of suggestions) {
      if (meal.kind === "suggestion" && picked.has(meal.menu.video.video_id)) {
        meal.menu.extra_ingredients.forEach(add);
      }
    }
    return list;
  }, [savedMeals, suggestions, picked]);

  // 코스 제안이 화면에 보이면 코스마다 한 번 남긴다(개선 2 측정의 분모).
  const viewTrackedRef = useRef<string | null>(null);
  useEffect(() => {
    if (isLoading || suggestions.length === 0 || viewTrackedRef.current === courseId) {
      return;
    }
    viewTrackedRef.current = courseId;
    track("course_view", { course_id: courseId, suggestions: suggestions.length });
    if (shoppingList.length > 0) {
      track("ingredient_list_view", { course_id: courseId, count: shoppingList.length });
    }
  }, [isLoading, suggestions.length, courseId, shoppingList.length]);

  async function handleSaveCourse() {
    if (!user || !rootRecipe || picked.size === 0 || isSavingCourse) {
      return;
    }
    const menus: CourseSavedMenu[] = suggestions.flatMap((meal) =>
      meal.kind === "suggestion" && picked.has(meal.menu.video.video_id)
        ? [{ name: meal.menu.name, video_id: meal.menu.video.video_id }]
        : [],
    );
    setIsSavingCourse(true);
    setSaveCourseError("");
    try {
      await updateRecipeCourseSaved({ recipeId: rootRecipe.id, userId: user.id, menus });
      track("course_save", {
        course_id: rootRecipe.id,
        picked: menus.length,
        skipped: suggestions.length - menus.length,
        menus: menus.map((menu) => menu.name).join(", "),
        levels: suggestions
          .flatMap((meal) =>
            meal.kind === "suggestion" && picked.has(meal.menu.video.video_id)
              ? [meal.menu.level ?? "none"]
              : [],
          )
          .join(", "),
      });
      setRecipes((prev) =>
        prev.map((item) =>
          item.id === rootRecipe.id
            ? { ...item, course_saved_menus: menus, course_saved_at: new Date().toISOString() }
            : item,
        ),
      );
      setPickedOverride(null);
    } catch (error) {
      console.error("Failed to save course:", error);
      setSaveCourseError("코스를 저장하지 못했어요. 다시 눌러 주세요.");
    } finally {
      setIsSavingCourse(false);
    }
  }

  function getJob(item: CoursePlaylistItem) {
    if (item.kind !== "suggestion") {
      return null;
    }
    return (
      courseCardJobs[getCourseCardJobKey(item.parent.id, item.menu.video.url)] ??
      null
    );
  }

  // 다른 화면으로 넘어가면(화면이 숨겨지면) 기다리던 끼니를 잊는다. 나중에 코스로 돌아왔을 때
  // 그사이 다 읽힌 레시피로 갑자기 넘어가지 않게.
  useEffect(() => {
    return () => setOpeningKey(null);
  }, []);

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
    track("next_meal_pick", {
      menu: item.menu.name,
      parent_id: item.parent.id,
      level: item.menu.level ?? "none",
    });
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
        {meal.kind === "saved" ? (
          <span className="w-5 shrink-0 text-center text-[15px] font-medium text-point-ink">
            {meal.mealNumber}
          </span>
        ) : (
          <span
            aria-hidden="true"
            className={`flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full border-2 ${
              picked.has(meal.menu.video.video_id)
                ? "border-point bg-point text-white"
                : "border-line bg-background text-transparent"
            }`}
          >
            <svg viewBox="0 0 24 24" fill="none" className="h-3.5 w-3.5">
              <path
                d="M5 12.5L10 17L19 7.5"
                stroke="currentColor"
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </span>
        )}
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
          {meal.kind === "suggestion" && meal.menu.level && (
            <p className="mb-0.5 text-[12px] font-medium text-point-ink">
              {COURSE_MENU_LEVEL_LABEL[meal.menu.level]}
            </p>
          )}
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
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              handleOpenSuggestion(meal);
            }}
            className={`flex shrink-0 items-center gap-1 rounded-full py-1.5 pr-3 pl-2.5 text-[13px] font-medium active:opacity-70 ${
              isExhausted ? "bg-surface text-muted" : "bg-point-light text-foreground"
            }`}
          >
            <BoltIcon className="h-[14px] w-[14px]" muted={isExhausted} />
            담기
          </button>
        )}
      </div>
    );

    return (
      <li key={meal.key} className="border-b border-line last:border-b-0">
        {meal.kind === "saved" ? (
          <Link
            href={`/recipe/${meal.recipe.id}`}
            onClick={(event) => {
              if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
                return;
              }
              event.preventDefault();
              navigateToOrBack(router, `/recipe/${meal.recipe.id}`);
            }}
            className="block active:opacity-70"
          >
            {body}
          </Link>
        ) : (
          <div
            role="checkbox"
            aria-checked={picked.has(meal.menu.video.video_id)}
            tabIndex={0}
            onClick={() => togglePick(meal.menu.video.video_id)}
            onKeyDown={(event) => {
              if (event.key === " " || event.key === "Enter") {
                event.preventDefault();
                togglePick(meal.menu.video.video_id);
              }
            }}
            className="block w-full cursor-pointer text-left"
          >
            {body}
          </div>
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
              먹고 싶은 것 보기
            </Link>
          </div>
        ) : (
          <>
            <ol className="flex flex-col">{savedMeals.map(renderMeal)}</ol>
            {suggestions.length > 0 && (
              <section className="mt-9">
                <h2 className="text-[17px] font-semibold tracking-[-0.01em] text-foreground">
                  다음엔 뭐 먹을까요?
                </h2>
                <p
                  className={`mt-1 text-[13px] ${limitNotice ? "text-danger" : "text-muted"}`}
                >
                  {limitNotice
                    ? IMPORT_EXHAUSTED_MESSAGE
                    : "얼마나 바꿔 먹고 싶은지에 맞춰 골라 보세요."}
                </p>
                <ul className="mt-2 flex flex-col">{suggestions.map(renderMeal)}</ul>
              </section>
            )}
            {shoppingList.length > 0 && (
              <section className="mt-9">
                <h2 className="text-[17px] font-semibold tracking-[-0.01em] text-foreground">
                  이 코스에 필요한 재료
                </h2>
                <p className="mt-2 text-[15px] leading-relaxed text-foreground">
                  {shoppingList.join(", ")}
                </p>
              </section>
            )}
            {suggestions.length > 0 && (
              <div className="sticky bottom-0 -mx-5 -mb-12 mt-auto bg-background px-5 pt-6 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
                {saveCourseError && (
                  <p className="mb-2 text-center text-[13px] text-danger">{saveCourseError}</p>
                )}
                <button
                  type="button"
                  disabled={picked.size === 0 || isPickSaved || isSavingCourse}
                  onClick={() => void handleSaveCourse()}
                  className="h-14 w-full rounded-2xl bg-point text-[17px] font-semibold text-white transition-[transform,opacity] active:scale-[0.98] disabled:opacity-50 disabled:active:scale-100"
                >
                  {isPickSaved
                    ? "이 코스로 정했어요"
                    : picked.size === 0
                      ? "먹고 싶은 메뉴를 골라 주세요"
                      : "이 코스로 할게요"}
                </button>
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}
