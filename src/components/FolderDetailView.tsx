"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useAuth } from "@/components/AnonymousAuthProvider";
import { ImportRecipeFlow } from "@/components/ImportRecipeFlow";
import { RecipeCover } from "@/components/RecipeCover";
import { fetchFolderById, fetchUserFolderRows } from "@/lib/folders";
import { fetchUserRecipes } from "@/lib/recipes";
import type { Folder, Recipe } from "@/types/recipe";

export function FolderDetailView() {
  const params = useParams<{ id: string }>();
  const { user, isReady } = useAuth();
  const folderParam = typeof params?.id === "string" ? params.id : "";
  const isAllFolder = folderParam === "all";

  const [folder, setFolder] = useState<Folder | null>(null);
  const [folders, setFolders] = useState<Folder[]>([]);
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [isImportOpen, setIsImportOpen] = useState(false);

  const currentKey = user && folderParam ? `${user.id}:${folderParam}` : null;

  useEffect(() => {
    if (!isReady || !user || !folderParam) {
      return;
    }

    let active = true;
    const key = `${user.id}:${folderParam}`;

    const folderPromise = isAllFolder
      ? Promise.resolve<Folder | null>(null)
      : fetchFolderById(folderParam, user.id);

    Promise.all([
      folderPromise,
      fetchUserFolderRows(user.id),
      fetchUserRecipes(user.id),
    ])
      .then(([foundFolder, allFolders, allRecipes]) => {
        if (active) {
          setFolder(foundFolder);
          setFolders(allFolders);
          setRecipes(allRecipes);
          setLoadedKey(key);
        }
      })
      .catch((error) => {
        console.error("Failed to fetch folder recipes:", error);
        if (active) {
          setLoadedKey(key);
        }
      });

    return () => {
      active = false;
    };
  }, [isReady, user, folderParam, isAllFolder]);

  const isLoading =
    !isReady || (currentKey !== null && loadedKey !== currentKey);

  const allUserRecipes = useMemo(
    () => (user ? recipes : []),
    [user, recipes],
  );
  const visibleFolders = useMemo(
    () => (user ? folders : []),
    [user, folders],
  );

  const folderRecipes = useMemo(() => {
    if (isAllFolder) {
      return allUserRecipes;
    }
    return allUserRecipes.filter((recipe) => recipe.folder_id === folderParam);
  }, [allUserRecipes, isAllFolder, folderParam]);

  const title = isAllFolder ? "전체" : (folder?.name ?? "");

  return (
    <div className="relative flex flex-1 flex-col bg-background">
      <header className="px-5 pt-4 pb-5">
        <Link
          href="/"
          aria-label="뒤로 가기"
          className="flex h-9 w-9 items-center justify-center rounded-full border border-line bg-background text-foreground"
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

        {isLoading ? (
          <div className="mt-4 h-8 w-36 animate-pulse rounded bg-placeholder" />
        ) : (
          <h1 className="mt-4 break-words text-2xl font-bold tracking-tight text-foreground">
            {title}
          </h1>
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
        ) : folderRecipes.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center pb-16 text-center">
            <p className="text-[15px] font-medium text-foreground">
              이 폴더에 레시피가 아직 없어요
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-x-3.5 gap-y-5">
            {folderRecipes.map((recipe) => (
              <Link
                key={recipe.id}
                href={`/recipe/${recipe.id}`}
                className="group flex min-w-0 flex-col"
              >
                <RecipeCover
                  recipe={recipe}
                  aspectClassName="aspect-[4/3]"
                  roundedClassName="rounded-xl"
                />
                <p className="mt-2 line-clamp-2 break-words text-sm font-medium leading-snug text-foreground">
                  {recipe.name}
                </p>
              </Link>
            ))}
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
        existingRecipes={allUserRecipes}
        folders={visibleFolders}
        defaultFolderId={isAllFolder ? null : folderParam}
        onClose={() => setIsImportOpen(false)}
        onSaved={(saved) => {
          setRecipes((prev) => [...[...saved].reverse(), ...prev]);
        }}
        onFolderCreated={(created) => {
          setFolders((prev) => [created, ...prev]);
        }}
      />
    </div>
  );
}
