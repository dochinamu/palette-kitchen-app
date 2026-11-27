"use client";

import { useEffect, useState, type FormEvent } from "react";
import Image from "next/image";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useAuth } from "@/components/AnonymousAuthProvider";
import { BowlIcon } from "@/components/BowlIcon";
import { ImportRecipeFlow } from "@/components/ImportRecipeFlow";
import { createUserFolder, fetchUserFolderRows } from "@/lib/folders";
import { navigateBackOrFallback } from "@/lib/navigation-history";
import { deleteRecipePhotoByUrl } from "@/lib/photo";
import {
  deleteUserRecipe,
  fetchRecipeById,
  fetchUserRecipes,
  updateRecipeCourseSuggestions,
  updateRecipeFolder,
} from "@/lib/recipes";
import { getSupabaseAccessToken } from "@/lib/supabase";
import { toCanonicalYouTubeUrl } from "@/lib/youtube";
import type {
  CourseApiResponse,
  CourseMenuSuggestion,
  Folder,
  Recipe,
} from "@/types/recipe";

function getEmbedUrl(videoId: string, startSeconds: number | null): string {
  if (startSeconds === null) {
    return `https://www.youtube.com/embed/${videoId}`;
  }

  const start = Math.max(0, startSeconds - 3);
  return `https://www.youtube.com/embed/${videoId}?start=${start}`;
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

export function RecipeDetailView() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { user, isReady } = useAuth();
  const recipeId = typeof params?.id === "string" ? params.id : "";

  const [recipe, setRecipe] = useState<Recipe | null>(null);
  const [folders, setFolders] = useState<Folder[]>([]);
  const [userRecipes, setUserRecipes] = useState<Recipe[]>([]);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [checkedIngredients, setCheckedIngredients] = useState<Set<number>>(
    () => new Set(),
  );
  const [isCourseExpanded, setIsCourseExpanded] = useState(false);
  const [isLoadingCourse, setIsLoadingCourse] = useState(false);
  const [courseError, setCourseError] = useState("");
  const [courseImportUrl, setCourseImportUrl] = useState<string | null>(null);
  const [isFolderSheetOpen, setIsFolderSheetOpen] = useState(false);
  const [isUpdatingFolder, setIsUpdatingFolder] = useState(false);
  const [isNewFolderOpen, setIsNewFolderOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [isCreatingFolder, setIsCreatingFolder] = useState(false);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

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
          setCheckedIngredients(new Set());
          setIsCourseExpanded(false);
          setIsLoadingCourse(false);
          setCourseError("");
          setCourseImportUrl(null);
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
  }, [isReady, user, recipeId]);

  const isLoading =
    !isReady || (currentKey !== null && loadedKey !== currentKey);

  function handleBack() {
    const fallbackUrl = recipe?.folder_id ? `/folder/${recipe.folder_id}` : "/";
    navigateBackOrFallback(router, fallbackUrl);
  }

  async function handleFetchCourse() {
    if (!recipe || !user || isLoadingCourse) {
      return;
    }

    if (recipe.course_suggestions && recipe.course_suggestions.length > 0) {
      setCourseError("");
      setIsCourseExpanded(true);
      return;
    }

    setIsLoadingCourse(true);
    setCourseError("");

    try {
      const accessToken = await getSupabaseAccessToken();
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      if (accessToken) {
        headers.Authorization = `Bearer ${accessToken}`;
      }

      const response = await fetch("/api/course", {
        method: "POST",
        headers,
        body: JSON.stringify({
          recipeId: recipe.id,
          name: recipe.name ?? "",
          ingredients: recipe.ingredients,
        }),
      });

      const data = (await response.json().catch(() => ({}))) as
        | CourseApiResponse
        | { error?: string };

      if (!response.ok || "error" in data || !("menus" in data)) {
        const message =
          "error" in data && typeof data.error === "string" && data.error.trim()
            ? data.error
            : "이어 먹을 메뉴를 찾지 못했어요";
        setCourseError(message);
        return;
      }

      const menus: CourseMenuSuggestion[] = Array.isArray(data.menus)
        ? data.menus.slice(0, 3)
        : [];

      if (menus.length === 0) {
        setCourseError("이어 먹을 메뉴를 찾지 못했어요");
        return;
      }

      const generatedAt = new Date().toISOString();
      try {
        const updated = await updateRecipeCourseSuggestions({
          recipeId: recipe.id,
          userId: user.id,
          suggestions: menus,
          generatedAt,
        });
        setRecipe(updated);
      } catch (saveError) {
        console.error("Failed to save course suggestions:", saveError);
        setRecipe({
          ...recipe,
          course_suggestions: menus,
          course_generated_at: generatedAt,
        });
      }

      setIsCourseExpanded(true);
    } catch (error) {
      console.error("Failed to fetch course suggestions:", error);
      setCourseError("이어 먹을 메뉴를 찾지 못했어요");
    } finally {
      setIsLoadingCourse(false);
    }
  }

  function handleToggleIngredient(index: number) {
    setCheckedIngredients((prev) => {
      const next = new Set(prev);
      if (next.has(index)) {
        next.delete(index);
      } else {
        next.add(index);
      }
      return next;
    });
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
  const courseFromRecipe = recipe.course_from
    ? (userRecipes.find((item) => item.id === recipe.course_from) ?? null)
    : null;
  const courseMenus = recipe.course_suggestions ?? [];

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

        <Link
          href={`/recipe/${recipe.id}/edit`}
          className="rounded-full border border-line bg-background px-3.5 py-1.5 text-xs font-semibold text-foreground"
        >
          수정
        </Link>
      </header>

      <div
        className={`relative w-full overflow-hidden ${
          isYouTubeVideo
            ? "aspect-video bg-placeholder"
            : recipe.photo_url
              ? "aspect-[4/3] bg-placeholder"
              : "flex aspect-[4/3] items-center justify-center bg-tomato-light"
        }`}
      >
        {isYouTubeVideo && recipe.video_id ? (
          <iframe
            src={getEmbedUrl(recipe.video_id, recipe.start_seconds)}
            title={recipe.name ?? "YouTube video"}
            className="h-full w-full border-0"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
          />
        ) : recipe.photo_url ? (
          <Image
            src={recipe.photo_url}
            alt={recipe.name ?? ""}
            fill
            unoptimized
            className="object-cover"
          />
        ) : (
          <BowlIcon className="h-14 w-14 text-tomato" />
        )}
      </div>

      <main className="flex flex-1 flex-col px-5 pt-6 pb-12">
        <h1 className="break-words text-2xl font-bold leading-snug tracking-tight text-foreground">
          {recipe.name}
        </h1>

        {courseFromRecipe?.name && (
          <Link
            href={`/recipe/${courseFromRecipe.id}`}
            className="mt-1.5 inline-block self-start text-xs text-muted underline underline-offset-4"
          >
            {courseFromRecipe.name}에서 이어진 한 끼
          </Link>
        )}

        <div className="mt-3 flex items-center justify-between gap-3">
          <button
            type="button"
            disabled={isUpdatingFolder}
            onClick={() => setIsFolderSheetOpen(true)}
            className="min-w-0 truncate rounded-full border border-line bg-background px-3.5 py-1.5 text-xs font-medium text-foreground disabled:opacity-50"
          >
            {folderChipLabel}
          </button>

          {originalVideoUrl && (
            <a
              href={originalVideoUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="shrink-0 text-sm text-muted underline underline-offset-4"
            >
              원본 영상 보기
            </a>
          )}
        </div>

        <section className="mt-8">
          <h2 className="text-base font-bold tracking-tight text-foreground">
            재료
          </h2>

          <ul className="mt-3 divide-y divide-line border-t border-line">
            {recipe.ingredients.map((ingredient, index) => {
              const isChecked = checkedIngredients.has(index);

              return (
                <li key={`${ingredient.name}-${index}`}>
                  <button
                    type="button"
                    onClick={() => handleToggleIngredient(index)}
                    className="flex w-full items-center gap-3 py-3.5 text-left"
                  >
                    <span
                      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-colors ${
                        isChecked
                          ? "border-tomato bg-tomato text-white"
                          : "border-line bg-background text-transparent"
                      }`}
                    >
                      <svg
                        viewBox="0 0 16 16"
                        fill="none"
                        xmlns="http://www.w3.org/2000/svg"
                        className="h-3 w-3"
                        aria-hidden="true"
                      >
                        <path
                          d="M3.5 8.5L6.5 11.5L12.5 4.5"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    </span>

                    <span
                      className={`min-w-0 flex-1 break-words text-[15px] leading-snug ${
                        isChecked
                          ? "text-muted line-through"
                          : "text-foreground"
                      }`}
                    >
                      {ingredient.name}
                    </span>

                    {ingredient.amount ? (
                      <span className="max-w-[45%] shrink-0 break-words text-right text-sm text-muted">
                        {ingredient.amount}
                      </span>
                    ) : null}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>

        {recipe.ingredients.length > 0 && (
          <section className="mt-6">
            {isCourseExpanded && courseMenus.length > 0 ? (
              <div>
                <h2 className="text-sm font-bold tracking-tight text-foreground">
                  이 재료로 이어 먹을 수 있어요
                </h2>
                <div className="mt-3 flex flex-col gap-3">
                  {courseMenus.slice(0, 3).map((menu) => {
                    const reusedText = `이어 쓰는 재료 ${menu.reused_ingredients.join(", ")}`;
                    const extraText =
                      menu.extra_ingredients.length > 0
                        ? `추가 재료 ${menu.extra_ingredients.join(", ")}`
                        : "추가 재료 없음";

                    const cardContent = (
                      <>
                        <div className="relative aspect-video w-[112px] shrink-0 overflow-hidden rounded-lg bg-placeholder">
                          {menu.video ? (
                            <Image
                              src={menu.video.thumbnail_url}
                              alt={menu.name}
                              fill
                              unoptimized
                              className="object-cover"
                            />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center bg-tomato-light">
                              <BowlIcon className="h-7 w-7 text-tomato" />
                            </div>
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-bold text-foreground">
                            {menu.name}
                          </p>
                          <p className="mt-1 truncate text-xs text-muted">
                            {reusedText}
                          </p>
                          <p className="mt-0.5 truncate text-xs text-muted">
                            {extraText}
                          </p>
                        </div>
                      </>
                    );

                    if (menu.video) {
                      const videoUrl = menu.video.url;
                      return (
                        <button
                          key={menu.name}
                          type="button"
                          onClick={() => setCourseImportUrl(videoUrl)}
                          className="flex w-full items-center gap-3 rounded-xl border border-line bg-background p-2.5 text-left transition-colors active:bg-placeholder"
                        >
                          {cardContent}
                        </button>
                      );
                    }

                    const searchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(
                      `${menu.name} 레시피`,
                    )}`;

                    return (
                      <a
                        key={menu.name}
                        href={searchUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex w-full items-center gap-3 rounded-xl border border-line bg-background p-2.5 text-left transition-colors active:bg-placeholder"
                      >
                        {cardContent}
                      </a>
                    );
                  })}
                </div>
              </div>
            ) : isLoadingCourse ? (
              <div className="w-full rounded-xl bg-tomato-light py-3.5 text-center text-sm font-semibold text-tomato">
                이어 먹을 메뉴를 찾고 있어요
              </div>
            ) : (
              <div>
                <button
                  type="button"
                  onClick={() => void handleFetchCourse()}
                  className="w-full rounded-xl bg-tomato-light py-3.5 text-sm font-semibold text-tomato transition-opacity active:opacity-80"
                >
                  이 재료로 이어 먹기
                </button>
                {courseError && (
                  <p className="mt-2 text-center text-xs text-tomato">
                    {courseError}
                  </p>
                )}
              </div>
            )}
          </section>
        )}

        <section className="mt-9">
          <h2 className="text-base font-bold tracking-tight text-foreground">
            만드는 법
          </h2>

          <ol className="mt-3.5 flex flex-col gap-4">
            {recipe.steps.map((stepText, index) => (
              <li key={index} className="flex items-start gap-3">
                <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-tomato-light text-xs font-bold text-tomato">
                  {index + 1}
                </span>
                <p className="min-w-0 flex-1 break-words text-[15px] leading-relaxed text-foreground">
                  {stepText}
                </p>
              </li>
            ))}
          </ol>
        </section>

        <div className="mt-12 flex justify-center border-t border-line pt-6">
          <button
            type="button"
            onClick={() => setIsDeleteDialogOpen(true)}
            className="text-sm text-muted"
          >
            레시피 삭제
          </button>
        </div>
      </main>

      <ImportRecipeFlow
        isOpen={Boolean(courseImportUrl)}
        existingRecipes={userRecipes}
        folders={folders}
        defaultFolderId={recipe.folder_id}
        initialInput={courseImportUrl ?? undefined}
        courseFromRecipeId={recipe.id}
        onClose={() => setCourseImportUrl(null)}
        onSaved={(saved) => {
          setUserRecipes((prev) => [...[...saved].reverse(), ...prev]);
          if (saved[0]?.id) {
            router.push(`/recipe/${saved[0].id}`);
          }
        }}
        onFolderCreated={(created) => {
          setFolders((prev) => [created, ...prev]);
        }}
      />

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
                  <CheckMarkIcon className="h-5 w-5 shrink-0 text-tomato" />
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
                      <CheckMarkIcon className="h-5 w-5 shrink-0 text-tomato" />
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
                className="flex w-full items-center py-3.5 text-left text-[15px] font-semibold text-tomato"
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
                className="w-full rounded-xl border border-line bg-background px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted focus:border-tomato focus:outline-none"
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
                  className="flex-1 rounded-xl bg-tomato py-3 text-sm font-semibold text-white disabled:opacity-40"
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
                className="flex-1 rounded-xl bg-tomato py-3 text-sm font-semibold text-white disabled:opacity-40"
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
