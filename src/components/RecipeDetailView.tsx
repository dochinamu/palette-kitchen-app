"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import Image from "next/image";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useAuth } from "@/components/AnonymousAuthProvider";
import { BowlIcon } from "@/components/BowlIcon";
import { useImportJobs } from "@/components/ImportJobsProvider";
import { WishActions } from "@/components/WishActions";
import { findCourseTreeForRecipe, flattenCourseTree } from "@/lib/course-tree";
import { createUserFolder, fetchUserFolderRows } from "@/lib/folders";
import { navigateBackOrFallback, navigateToOrBack } from "@/lib/navigation-history";
import { deleteRecipePhotoByUrl } from "@/lib/photo";
import {
  deleteUserRecipe,
  fetchRecipeById,
  fetchUserRecipes,
  updateRecipeFolder,
} from "@/lib/recipes";
import { track } from "@/lib/track";
import { toCanonicalYouTubeUrl } from "@/lib/youtube";
import { COURSE_MENU_LEVEL_LABEL, type Folder, type Recipe } from "@/types/recipe";

function getEmbedUrl(videoId: string, startSeconds: number | null): string {
  if (startSeconds === null) {
    return `https://www.youtube.com/embed/${videoId}?autoplay=1`;
  }

  const start = Math.max(0, startSeconds - 3);
  return `https://www.youtube.com/embed/${videoId}?autoplay=1&start=${start}`;
}

function getYouTubeThumbnailUrl(videoId: string): string {
  return `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
}

function withStartTime(url: string, startSeconds: number | null): string {
  if (startSeconds === null) {
    return url;
  }
  const start = Math.max(0, startSeconds - 3);
  return `${url}${url.includes("?") ? "&" : "?"}t=${start}s`;
}

function PlayIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden className={className}>
      <path d="M8 5.5v13a1 1 0 0 0 1.5.86l11-6.5a1 1 0 0 0 0-1.72l-11-6.5A1 1 0 0 0 8 5.5Z" />
    </svg>
  );
}

function CheckMarkIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M4.5 10.5L8 14L15.5 6.5"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

// 12/1 검증 기간에는 이어 먹기만 재기 위해 폴더와 편집 입구를 숨긴다.
const SHOW_FOLDER_CHIP = false;
const SHOW_EDIT_BUTTON = false;

export function RecipeDetailView() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { user, isReady } = useAuth();
  const {
    courseMenuJobs,
    recipesRevision,
    foldersRevision,
    startCourseMenuJob,
  } = useImportJobs();
  const recipeId = typeof params?.id === "string" ? params.id : "";
  const searchParams = useSearchParams();
  // 홈에서 막 담고 들어왔으면 어디에 담겼는지 한 번 알려 준다.
  const [justSavedRecipeId] = useState<string | null>(() =>
    searchParams.get("saved") === "1" ? recipeId : null,
  );

  useEffect(() => {
    if (searchParams.get("saved") !== "1") {
      return;
    }
    window.history.replaceState(null, "", window.location.pathname);
  }, [searchParams]);

  const [recipe, setRecipe] = useState<Recipe | null>(null);
  const [folders, setFolders] = useState<Folder[]>([]);
  const [userRecipes, setUserRecipes] = useState<Recipe[]>([]);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [isFolderSheetOpen, setIsFolderSheetOpen] = useState(false);
  const [isUpdatingFolder, setIsUpdatingFolder] = useState(false);
  const [isNewFolderOpen, setIsNewFolderOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [isCreatingFolder, setIsCreatingFolder] = useState(false);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const ingredientsRef = useRef<HTMLElement | null>(null);

  const currentKey = user && recipeId ? `${user.id}:${recipeId}` : null;

  useEffect(() => {
    if (!isReady || !user || !recipeId) {
      return;
    }

    let active = true;
    const key = `${user.id}:${recipeId}`;

    Promise.all([
      fetchRecipeById(recipeId, user.id),
      fetchUserFolderRows(user.id),
      fetchUserRecipes(user.id),
    ])
      .then(([found, folderList, allRecipes]) => {
        if (active) {
          setRecipe(found);
          setFolders(folderList);
          setUserRecipes(allRecipes);
          setLoadedKey(key);
        }
      })
      .catch((error) => {
        console.error("Failed to fetch recipe:", error);
        if (active) {
          setRecipe(null);
          setLoadedKey(key);
        }
      });

    return () => {
      active = false;
    };
  }, [isReady, user, recipeId, recipesRevision, foldersRevision]);

  const embedCheckVideoId =
    recipe?.source === "youtube" && recipe.video_id ? recipe.video_id : null;
  const [embedCheck, setEmbedCheck] = useState<{
    videoId: string;
    embeddable: boolean;
  } | null>(null);
  const [playingVideoId, setPlayingVideoId] = useState<string | null>(null);

  useEffect(() => {
    if (!embedCheckVideoId) {
      return;
    }

    let active = true;
    fetch(`/api/youtube/embeddable?id=${encodeURIComponent(embedCheckVideoId)}`)
      .then((response) => (response.ok ? response.json() : null))
      .then((data: { embeddable?: unknown } | null) => {
        if (active) {
          setEmbedCheck({
            videoId: embedCheckVideoId,
            embeddable: data?.embeddable !== false,
          });
        }
      })
      .catch(() => {
        if (active) {
          setEmbedCheck({ videoId: embedCheckVideoId, embeddable: true });
        }
      });

    return () => {
      active = false;
    };
  }, [embedCheckVideoId]);

  const isLoading =
    !isReady || (currentKey !== null && loadedKey !== currentKey);

  const activeCourseMenuJob = recipe ? (courseMenuJobs[recipe.id] ?? null) : null;
  const courseMenus = useMemo(() => {
    if (!recipe) {
      return [];
    }
    if (recipe.course_suggestions && recipe.course_suggestions.length > 0) {
      return recipe.course_suggestions;
    }
    return activeCourseMenuJob?.menus ?? [];
  }, [recipe, activeCourseMenuJob]);

  const courseTree = useMemo(() => {
    if (!recipe) {
      return null;
    }
    const mergedRecipes = userRecipes.map((item) =>
      item.id === recipe.id
        ? {
            ...recipe,
            course_suggestions:
              courseMenus.length > 0 ? courseMenus : recipe.course_suggestions,
          }
        : item,
    );
    return findCourseTreeForRecipe(mergedRecipes, recipe.id);
  }, [userRecipes, recipe, courseMenus]);

  const courseMeal = useMemo(() => {
    if (!courseTree || !recipe) {
      return null;
    }
    return (
      flattenCourseTree(courseTree).find((meal) => meal.recipe.id === recipe.id) ??
      null
    );
  }, [courseTree, recipe]);

  // 이 레시피가 들어 있는 코스. 이어 먹기로 다음 끼니를 찾아 두기만 했어도 코스로 본다.
  const courseLink = useMemo(() => {
    if (!recipe) {
      return null;
    }
    if (courseTree && courseMeal) {
      return {
        rootId: courseTree.root.recipe.id,
        rootName: courseTree.root.recipe.name ?? "",
        mealNumber: courseMeal.mealNumber,
      };
    }
    if (courseMenus.length > 0) {
      return { rootId: recipe.id, rootName: recipe.name ?? "", mealNumber: 1 };
    }
    return null;
  }, [recipe, courseTree, courseMeal, courseMenus]);

  // 첫 끼이고 아직 이어 담은 끼니가 없으면, 찾아 둔 다음 끼니를 작은 썸네일로 미리 보여 준다(12/8).
  // 코스 화면으로 끌고 가지 않고, 원할 때만 들어가게 한다.
  const coursePreview = useMemo(() => {
    if (!recipe || recipe.course_from || !courseLink || courseLink.rootId !== recipe.id) {
      return null;
    }
    const savedMealCount = courseTree ? flattenCourseTree(courseTree).length : 1;
    if (savedMealCount > 1) {
      return null;
    }
    const menus = courseMenus
      .filter((menu) => menu.video && menu.video.video_id !== recipe.video_id)
      .slice(0, 3);
    return menus.length > 0 ? menus : null;
  }, [recipe, courseLink, courseTree, courseMenus]);

  const previewTrackedRef = useRef<string | null>(null);
  useEffect(() => {
    if (!coursePreview || !recipe || previewTrackedRef.current === recipe.id) {
      return;
    }
    previewTrackedRef.current = recipe.id;
    track("course_preview_view", { recipe_id: recipe.id, count: coursePreview.length });
  }, [coursePreview, recipe]);

  // "이 재료로 다음 끼니 찾기"를 여기서 눌렀으면, 찾기가 끝나는 대로 코스 화면으로 가서 찾은 메뉴를 보여 준다.
  const goToCourseAfterMenusRef = useRef<string | null>(null);
  // 다른 화면으로 넘어가면 기다리던 코스 이동을 잊는다. 돌아왔을 때 갑자기 코스로 넘어가지 않게.
  useEffect(() => {
    const ref = goToCourseAfterMenusRef;
    return () => {
      ref.current = null;
    };
  }, []);
  const activeCourseMenuStatus = activeCourseMenuJob?.status ?? null;
  const foundMenuCount = activeCourseMenuJob?.menus?.length ?? 0;
  useEffect(() => {
    const waitingRecipeId = goToCourseAfterMenusRef.current;
    if (!waitingRecipeId || !recipe || recipe.id !== waitingRecipeId) {
      return;
    }
    if (activeCourseMenuStatus === "error") {
      goToCourseAfterMenusRef.current = null;
      return;
    }
    if (activeCourseMenuStatus !== "done" || foundMenuCount === 0) {
      return;
    }
    goToCourseAfterMenusRef.current = null;
    const target = courseLink?.rootId ?? recipe.id;
    queueMicrotask(() => router.push(`/course/${target}`));
  }, [activeCourseMenuStatus, foundMenuCount, recipe, courseLink, router]);

  function handleBack() {
    navigateBackOrFallback(router, "/");
  }

  async function handleSelectFolder(nextFolderId: string | null) {
    if (!user || !recipe || isUpdatingFolder) {
      return;
    }

    if (recipe.folder_id === nextFolderId) {
      setIsFolderSheetOpen(false);
      return;
    }

    const previousRecipe = recipe;
    setRecipe({ ...recipe, folder_id: nextFolderId });
    setIsFolderSheetOpen(false);
    setIsUpdatingFolder(true);

    try {
      const updated = await updateRecipeFolder({
        recipeId: recipe.id,
        userId: user.id,
        folderId: nextFolderId,
      });
      setRecipe(updated);
    } catch (error) {
      console.error("Failed to update recipe folder:", error);
      setRecipe(previousRecipe);
    } finally {
      setIsUpdatingFolder(false);
    }
  }

  async function handleCreateAndAssignFolder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = newFolderName.trim();
    if (!user || !recipe || !trimmed || isCreatingFolder) {
      return;
    }

    setIsCreatingFolder(true);
    try {
      const created = await createUserFolder({
        userId: user.id,
        name: trimmed,
      });
      setFolders((prev) => [created, ...prev]);

      const updated = await updateRecipeFolder({
        recipeId: recipe.id,
        userId: user.id,
        folderId: created.id,
      });
      setRecipe(updated);
      setNewFolderName("");
      setIsNewFolderOpen(false);
    } catch (error) {
      console.error("Failed to create folder:", error);
    } finally {
      setIsCreatingFolder(false);
    }
  }

  async function handleConfirmDelete() {
    if (!user || !recipe || isDeleting) {
      return;
    }

    setIsDeleting(true);
    try {
      await deleteUserRecipe(recipe.id, user.id);
      if (recipe.photo_url) {
        void deleteRecipePhotoByUrl(recipe.photo_url);
      }
      router.replace("/");
    } catch (error) {
      console.error("Failed to delete recipe:", error);
      setIsDeleting(false);
      setIsDeleteDialogOpen(false);
    }
  }

  if (isLoading) {
    return (
      <div className="flex flex-1 flex-col bg-background">
        <header className="sticky top-0 z-20 flex h-[52px] items-center justify-between border-b border-line bg-background px-4">
          <button
            type="button"
            onClick={handleBack}
            aria-label="뒤로 가기"
            className="flex h-9 w-9 items-center justify-center rounded-full text-foreground"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              className="h-5 w-5"
              aria-hidden="true"
            >
              <path
                d="M15 6L9 12L15 18"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
          <div className="h-7 w-14 animate-pulse rounded-full bg-placeholder" />
        </header>
        <div className="aspect-video w-full animate-pulse bg-placeholder" />
        <div className="px-5 pt-6">
          <div className="h-7 w-2/3 animate-pulse rounded bg-placeholder" />
          <div className="mt-3 h-7 w-24 animate-pulse rounded-full bg-placeholder" />
        </div>
      </div>
    );
  }

  if (!recipe) {
    return (
      <div className="flex flex-1 flex-col bg-background">
        <header className="sticky top-0 z-20 flex h-[52px] items-center justify-between border-b border-line bg-background px-4">
          <button
            type="button"
            onClick={handleBack}
            aria-label="뒤로 가기"
            className="flex h-9 w-9 items-center justify-center rounded-full text-foreground"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              className="h-5 w-5"
              aria-hidden="true"
            >
              <path
                d="M15 6L9 12L15 18"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
        </header>
        <main className="flex flex-1 items-center justify-center px-5 pb-20 text-center">
          <p className="text-[15px] font-medium text-foreground">
            레시피를 찾을 수 없어요
          </p>
        </main>
      </div>
    );
  }

  const isYouTubeVideo =
    recipe.source === "youtube" && Boolean(recipe.video_id);
  const originalVideoUrl =
    recipe.video_url?.trim() ||
    (recipe.video_id ? toCanonicalYouTubeUrl(recipe.video_id) : null) ||
    (recipe.source === "tiktok" ? (recipe.source_url?.trim() ?? null) : null);
  const currentFolder = recipe.folder_id
    ? (folders.find((item) => item.id === recipe.folder_id) ?? null)
    : null;
  const folderChipLabel = currentFolder?.name ?? "폴더 없음";
  const isCourseMenuLoading = activeCourseMenuJob?.status === "loading";
  const courseMenuError =
    activeCourseMenuJob?.status === "error"
      ? activeCourseMenuJob.errorMessage
      : "";

  return (
    <div className="flex flex-1 flex-col bg-background">
      <header className="sticky top-0 z-20 flex h-[52px] items-center justify-between border-b border-line bg-background px-4">
        <button
          type="button"
          onClick={handleBack}
          aria-label="뒤로 가기"
          className="flex h-9 w-9 items-center justify-center rounded-full text-foreground"
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            className="h-5 w-5"
            aria-hidden="true"
          >
            <path
              d="M15 6L9 12L15 18"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>

        <div className="flex items-center gap-1">
          {SHOW_EDIT_BUTTON && (
          <Link
            href={`/recipe/${recipe.id}/edit`}
            className="rounded-full border border-line bg-background px-3.5 py-1.5 text-xs font-semibold text-foreground"
          >
            수정
          </Link>
          )}
        </div>
      </header>

      {justSavedRecipeId === recipe.id && (
        <Link
          href="/"
          className="flex items-center justify-between gap-3 bg-point-light px-5 py-3 text-sm font-semibold text-foreground"
        >
          <span>먹고 싶은 것에 담았어요</span>
          <span className="shrink-0 text-muted">보기</span>
        </Link>
      )}

      <div
        className={`relative w-full overflow-hidden ${
          isYouTubeVideo
            ? "aspect-video bg-placeholder"
            : recipe.photo_url
              ? "aspect-[4/3] bg-placeholder"
              : "flex aspect-[4/3] items-center justify-center bg-surface"
        }`}
      >
        {isYouTubeVideo && recipe.video_id ? (
          playingVideoId === recipe.video_id ? (
            <iframe
              src={getEmbedUrl(recipe.video_id, recipe.start_seconds)}
              title={recipe.name ?? "YouTube video"}
              className="h-full w-full border-0"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
            />
          ) : (
            <button
              type="button"
              aria-label={recipe.name ?? "영상 재생"}
              onClick={() => {
                const videoId = recipe.video_id;
                if (!videoId) {
                  return;
                }
                const isBlocked =
                  embedCheck?.videoId === videoId && !embedCheck.embeddable;
                track("video_play", { recipe_id: recipe.id, embedded: !isBlocked });
                if (isBlocked) {
                  const url = withStartTime(
                    originalVideoUrl ?? toCanonicalYouTubeUrl(videoId),
                    recipe.start_seconds,
                  );
                  window.open(url, "_blank", "noopener,noreferrer");
                  return;
                }
                setPlayingVideoId(videoId);
              }}
              className="group absolute inset-0 block h-full w-full"
            >
              <Image
                src={getYouTubeThumbnailUrl(recipe.video_id)}
                alt={recipe.name ?? ""}
                fill
                unoptimized
                priority
                className="object-cover"
              />
              <span className="absolute left-1/2 top-1/2 flex h-14 w-14 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-black/45 text-white transition-transform group-active:scale-95">
                <PlayIcon className="ml-0.5 h-6 w-6" />
              </span>
            </button>
          )
        ) : recipe.photo_url ? (
          <Image
            src={recipe.photo_url}
            alt={recipe.name ?? ""}
            fill
            unoptimized
            className="object-cover"
          />
        ) : (
          <BowlIcon className="h-14 w-14 text-point" />
        )}
      </div>

      <main className="flex flex-1 flex-col px-5 pt-6 pb-12">
        <h1 className="break-words text-2xl font-semibold leading-snug tracking-tight text-foreground">
          {recipe.name}
        </h1>

        <div className="mt-3 flex items-center justify-between gap-3">
          {SHOW_FOLDER_CHIP && (
          <button
            type="button"
            disabled={isUpdatingFolder}
            onClick={() => setIsFolderSheetOpen(true)}
            className="min-w-0 truncate rounded-full border border-line bg-background px-3.5 py-1.5 text-xs font-medium text-foreground disabled:opacity-50"
          >
            {folderChipLabel}
          </button>
          )}

          {originalVideoUrl && (
            <a
              href={originalVideoUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => track("video_original", { recipe_id: recipe.id })}
              className="shrink-0 text-sm text-muted underline underline-offset-4"
            >
              원본 영상 보기
            </a>
          )}
        </div>

        {user && (
          <WishActions
            recipe={recipe}
            userId={user.id}
            onChange={setRecipe}
            onCook={() => {
              ingredientsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
            }}
          />
        )}

        {recipe.ingredients.length > 0 && (
        <section ref={ingredientsRef} className="mt-8 scroll-mt-4">
          <h2 className="text-base font-bold tracking-tight text-foreground">
            재료
          </h2>

          <ul className="mt-3 divide-y divide-line border-t border-line">
            {recipe.ingredients.map((ingredient, index) => (
              <li
                key={`${ingredient.name}-${index}`}
                className="flex items-center justify-between gap-3 py-3.5"
              >
                <span className="min-w-0 flex-1 break-words text-[15px] leading-snug text-foreground">
                  {ingredient.name}
                </span>

                {ingredient.amount ? (
                  <span className="max-w-[45%] shrink-0 break-words text-right text-sm text-muted">
                    {ingredient.amount}
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
        )}

        {recipe.steps.length > 0 && (
        <section className="mt-9">
          <h2 className="text-base font-bold tracking-tight text-foreground">
            만드는 법
          </h2>

          <ol className="mt-3.5 flex flex-col gap-4">
            {recipe.steps.map((stepText, index) => (
              <li key={index} className="flex items-start gap-3">
                <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-point-light text-xs font-bold text-foreground">
                  {index + 1}
                </span>
                <p className="min-w-0 flex-1 break-words text-[15px] leading-relaxed text-foreground">
                  {stepText}
                </p>
              </li>
            ))}
          </ol>
        </section>
        )}

        {recipe.kind !== "place" && (
          <div className="mt-6">
        {coursePreview ? (
          <Link
            href={`/course/${recipe.id}`}
            onClick={(event) => {
              track("course_open", { from: "detail_preview", course_id: recipe.id });
              if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
                return;
              }
              event.preventDefault();
              navigateToOrBack(router, `/course/${recipe.id}`);
            }}
            className="mt-5 block rounded-2xl border border-line px-4 pt-3.5 pb-4 active:bg-surface"
          >
            <span className="flex items-center justify-between gap-3">
              <span className="text-[15px] font-semibold text-foreground">
                이 재료로 이어 먹을 수 있어요
              </span>
              <span className="shrink-0 text-sm text-muted">코스 보기</span>
            </span>
            <span className="mt-3 grid grid-cols-3 gap-2.5">
              {coursePreview.map((menu) => (
                <span key={menu.video?.video_id ?? menu.name} className="min-w-0">
                  <span className="relative block aspect-video w-full overflow-hidden rounded-lg bg-surface">
                    {menu.video?.thumbnail_url && (
                      <Image
                        src={menu.video.thumbnail_url}
                        alt=""
                        fill
                        unoptimized
                        sizes="120px"
                        className="object-cover"
                      />
                    )}
                  </span>
                  {menu.level && (
                    <span className="mt-1.5 block truncate text-[12px] text-point-ink">
                      {COURSE_MENU_LEVEL_LABEL[menu.level]}
                    </span>
                  )}
                  <span
                    className={`${menu.level ? "mt-0.5" : "mt-1.5"} block truncate text-[13px] text-foreground`}
                  >
                    {menu.name}
                  </span>
                </span>
              ))}
            </span>
          </Link>
        ) : (
          courseLink && (
          <Link
            href={`/course/${courseLink.rootId}`}
            onClick={(event) => {
              track("course_open", { from: "detail", course_id: courseLink.rootId });
              if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
                return;
              }
              event.preventDefault();
              navigateToOrBack(router, `/course/${courseLink.rootId}`);
            }}
            className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-line px-4 py-3 text-sm text-foreground active:bg-surface"
          >
            <span className="min-w-0 truncate">
              <span className="font-semibold">{courseLink.rootName} 코스</span>
              <span className="text-muted"> {courseLink.mealNumber}끼째</span>
            </span>
            <span className="shrink-0 text-muted">코스 보기</span>
          </Link>
          )
        )}

        {recipe.ingredients.length > 0 && courseMenus.length === 0 && (
          <section className="mt-6">
            {isCourseMenuLoading ? (
              <div className="rounded-xl border border-line px-4 py-3">
                <p className="text-[13px] text-muted">이 재료로 이어 먹을 메뉴를 찾고 있어요</p>
                <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-surface">
                  <div
                    className="h-full rounded-full bg-point transition-[width] duration-150 ease-out"
                    style={{
                      width: `${Math.round(activeCourseMenuJob?.progress ?? 0)}%`,
                    }}
                  />
                </div>
              </div>
            ) : (
              <div>
                <button
                  type="button"
                  onClick={() => {
                    goToCourseAfterMenusRef.current = recipe.id;
                    track("next_menus_start", {
                      recipe_id: recipe.id,
                      recipe: recipe.name ?? "",
                    });
                    startCourseMenuJob({
                      recipeId: recipe.id,
                      name: recipe.name ?? "",
                      ingredients: recipe.ingredients,
                    });
                  }}
                  className="w-full rounded-xl bg-point-light py-3.5 text-sm font-semibold text-foreground transition-opacity active:opacity-80"
                >
                  이 재료로 또 먹을 만한 것 찾기
                </button>
                {courseMenuError && (
                  <p className="mt-2 text-center text-xs text-point-ink">
                    {courseMenuError}
                  </p>
                )}
              </div>
            )}
          </section>
        )}
          </div>
        )}

        <div className="mt-12 flex justify-center border-t border-line pt-6">
          <button
            type="button"
            onClick={() => setIsDeleteDialogOpen(true)}
            className="text-sm text-muted"
          >
            {recipe.kind === "place" ? "가게 지우기" : "레시피 삭제"}
          </button>
        </div>
      </main>

      {isFolderSheetOpen && (
        <div
          className="fixed inset-0 z-40 flex items-end justify-center bg-black/35"
          onClick={() => setIsFolderSheetOpen(false)}
        >
          <div
            className="w-full max-w-[430px] rounded-t-2xl bg-background px-5 pt-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-[0_-8px_28px_rgba(31,26,23,0.12)]"
            onClick={(event) => event.stopPropagation()}
          >
            <h2 className="text-lg font-bold tracking-tight text-foreground">
              폴더
            </h2>

            <div className="mt-3 max-h-[55dvh] overflow-y-auto divide-y divide-line">
              <button
                type="button"
                onClick={() => void handleSelectFolder(null)}
                className="flex w-full items-center justify-between py-3.5 text-left text-[15px] font-medium text-foreground"
              >
                <span>폴더 없음</span>
                {recipe.folder_id === null && (
                  <CheckMarkIcon className="h-5 w-5 shrink-0 text-point" />
                )}
              </button>

              {folders.map((folder) => {
                const isSelected = recipe.folder_id === folder.id;
                return (
                  <button
                    key={folder.id}
                    type="button"
                    onClick={() => void handleSelectFolder(folder.id)}
                    className="flex w-full items-center justify-between gap-3 py-3.5 text-left text-[15px] font-medium text-foreground"
                  >
                    <span className="min-w-0 flex-1 truncate">
                      {folder.name}
                    </span>
                    {isSelected && (
                      <CheckMarkIcon className="h-5 w-5 shrink-0 text-point" />
                    )}
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() => {
                  setIsFolderSheetOpen(false);
                  setNewFolderName("");
                  setIsNewFolderOpen(true);
                }}
                className="flex w-full items-center py-3.5 text-left text-[15px] font-semibold text-point-ink"
              >
                + 새 폴더
              </button>
            </div>
          </div>
        </div>
      )}

      {isNewFolderOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 px-6"
          onClick={() => {
            if (!isCreatingFolder) {
              setIsNewFolderOpen(false);
            }
          }}
        >
          <div
            className="w-full max-w-[320px] rounded-2xl bg-background p-6 shadow-lg"
            onClick={(event) => event.stopPropagation()}
          >
            <h2 className="text-base font-bold tracking-tight text-foreground">
              새 폴더
            </h2>

            <form onSubmit={handleCreateAndAssignFolder} className="mt-4">
              <input
                type="text"
                value={newFolderName}
                onChange={(event) => setNewFolderName(event.target.value)}
                placeholder="폴더 이름"
                autoFocus
                disabled={isCreatingFolder}
                className="w-full rounded-xl border border-line bg-background px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted focus:border-point focus:outline-none"
              />

              <div className="mt-4 flex gap-2.5">
                <button
                  type="button"
                  disabled={isCreatingFolder}
                  onClick={() => setIsNewFolderOpen(false)}
                  className="flex-1 rounded-xl border border-line bg-background py-3 text-sm font-medium text-foreground disabled:opacity-40"
                >
                  취소
                </button>
                <button
                  type="submit"
                  disabled={!newFolderName.trim() || isCreatingFolder}
                  className="flex-1 rounded-xl bg-point py-3 text-sm font-semibold text-white disabled:opacity-40"
                >
                  저장
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {isDeleteDialogOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 px-6"
          onClick={() => {
            if (!isDeleting) {
              setIsDeleteDialogOpen(false);
            }
          }}
        >
          <div
            className="w-full max-w-[320px] rounded-2xl bg-background p-6 shadow-lg"
            onClick={(event) => event.stopPropagation()}
          >
            <p className="text-center text-[15px] font-semibold text-foreground">
              레시피를 삭제할까요?
            </p>
            <p className="mt-1.5 text-center text-sm text-muted">
              삭제한 레시피는 되돌릴 수 없어요.
            </p>
            <div className="mt-5 flex gap-2.5">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setIsDeleteDialogOpen(false)}
                className="flex-1 rounded-xl border border-line bg-background py-3 text-sm font-medium text-foreground disabled:opacity-40"
              >
                취소
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => void handleConfirmDelete()}
                className="flex-1 rounded-xl bg-point py-3 text-sm font-semibold text-white disabled:opacity-40"
              >
                삭제
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
