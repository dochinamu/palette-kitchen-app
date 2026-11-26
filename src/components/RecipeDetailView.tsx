"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useAuth } from "@/components/AnonymousAuthProvider";
import { BowlIcon } from "@/components/BowlIcon";
import { deleteRecipePhotoByUrl } from "@/lib/photo";
import { deleteUserRecipe, fetchRecipeById } from "@/lib/recipes";
import { toCanonicalYouTubeUrl } from "@/lib/youtube";
import type { Recipe } from "@/types/recipe";

function getEmbedUrl(videoId: string, startSeconds: number | null): string {
  if (startSeconds === null) {
    return `https://www.youtube.com/embed/${videoId}`;
  }

  const start = Math.max(0, startSeconds - 3);
  return `https://www.youtube.com/embed/${videoId}?start=${start}`;
}

export function RecipeDetailView() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { user, isReady } = useAuth();
  const recipeId = typeof params?.id === "string" ? params.id : "";

  const [recipe, setRecipe] = useState<Recipe | null>(null);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [checkedIngredients, setCheckedIngredients] = useState<Set<number>>(
    () => new Set(),
  );
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  const currentKey = user && recipeId ? `${user.id}:${recipeId}` : null;

  useEffect(() => {
    if (!isReady || !user || !recipeId) {
      return;
    }

    let active = true;
    const key = `${user.id}:${recipeId}`;

    fetchRecipeById(recipeId, user.id)
      .then((found) => {
        if (active) {
          setRecipe(found);
          setCheckedIngredients(new Set());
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
          <Link
            href="/"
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
          </Link>
          <div className="h-7 w-14 animate-pulse rounded-full bg-placeholder" />
        </header>
        <div className="aspect-video w-full animate-pulse bg-placeholder" />
        <div className="px-5 pt-6">
          <div className="h-7 w-2/3 animate-pulse rounded bg-placeholder" />
          <div className="mt-3 h-4 w-28 animate-pulse rounded bg-placeholder" />
        </div>
      </div>
    );
  }

  if (!recipe) {
    return (
      <div className="flex flex-1 flex-col bg-background">
        <header className="sticky top-0 z-20 flex h-[52px] items-center justify-between border-b border-line bg-background px-4">
          <Link
            href="/"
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
          </Link>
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
  const sourceUrl =
    recipe.source_url?.trim() ||
    (isYouTubeVideo && recipe.video_id
      ? toCanonicalYouTubeUrl(recipe.video_id)
      : null);

  return (
    <div className="flex flex-1 flex-col bg-background">
      <header className="sticky top-0 z-20 flex h-[52px] items-center justify-between border-b border-line bg-background px-4">
        <Link
          href="/"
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
        </Link>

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

        {sourceUrl && (
          <a
            href={sourceUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-2 inline-flex w-fit text-sm text-muted underline underline-offset-4"
          >
            원본 보기
          </a>
        )}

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
