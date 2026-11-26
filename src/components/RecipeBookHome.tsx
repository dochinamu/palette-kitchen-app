"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { useAuth } from "@/components/AnonymousAuthProvider";
import { ImportRecipeFlow } from "@/components/ImportRecipeFlow";
import { RecipeCover } from "@/components/RecipeCover";
import { createUserFolder, fetchUserFolderRows } from "@/lib/folders";
import { fetchUserRecipes } from "@/lib/recipes";
import type { Folder, Recipe } from "@/types/recipe";

export function RecipeBookHome() {
  const { user, isReady } = useAuth();
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [folders, setFolders] = useState<Folder[]>([]);
  const [loadedUserId, setLoadedUserId] = useState<string | null>(null);
  const [isImportOpen, setIsImportOpen] = useState(false);

  const [isNewFolderOpen, setIsNewFolderOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [isCreatingFolder, setIsCreatingFolder] = useState(false);

  useEffect(() => {
    if (!isReady || !user) {
      return;
    }

    let active = true;
    Promise.all([fetchUserRecipes(user.id), fetchUserFolderRows(user.id)])
      .then(([recipeList, folderList]) => {
        if (active) {
          setRecipes(recipeList);
          setFolders(folderList);
          setLoadedUserId(user.id);
        }
      })
      .catch((error) => {
        console.error("Failed to fetch home data:", error);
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
  const visibleFolders = useMemo(
    () => (user ? folders : []),
    [user, folders],
  );

  const folderStats = useMemo(() => {
    const map = new Map<string, { count: number; latestRecipe: Recipe | null }>();
    for (const recipe of visibleRecipes) {
      if (!recipe.folder_id) {
        continue;
      }
      const existing = map.get(recipe.folder_id);
      if (!existing) {
        map.set(recipe.folder_id, { count: 1, latestRecipe: recipe });
      } else {
        existing.count += 1;
      }
    }
    return map;
  }, [visibleRecipes]);

  const latestOverallRecipe = visibleRecipes[0] ?? null;

  async function handleCreateFolder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = newFolderName.trim();
    if (!trimmed || isCreatingFolder) {
      return;
    }

    setIsCreatingFolder(true);
    try {
      const created = await createUserFolder({
        userId: user?.id,
        name: trimmed,
      });
      setFolders((prev) => [created, ...prev]);
      setNewFolderName("");
      setIsNewFolderOpen(false);
    } catch (error) {
      console.error("Failed to create folder:", error);
    } finally {
      setIsCreatingFolder(false);
    }
  }

  return (
    <div className="relative flex flex-1 flex-col bg-background">
      <header className="px-5 pt-7 pb-5">
        <p className="text-sm font-bold tracking-tight text-tomato">
          Palette Kitchen
        </p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight text-foreground">
          레시피북
        </h1>
      </header>

      <main className="flex flex-1 flex-col px-5 pb-28">
        {isLoading ? (
          <div className="grid grid-cols-2 gap-x-3.5 gap-y-5">
            {Array.from({ length: 4 }).map((_, index) => (
              <div key={index} className="flex flex-col">
                <div className="aspect-square w-full animate-pulse rounded-2xl bg-placeholder" />
                <div className="mt-2.5 h-4 w-2/3 animate-pulse rounded bg-placeholder" />
                <div className="mt-1.5 h-3 w-1/3 animate-pulse rounded bg-placeholder" />
              </div>
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-x-3.5 gap-y-5">
            <button
              type="button"
              onClick={() => {
                setNewFolderName("");
                setIsNewFolderOpen(true);
              }}
              className="group flex min-w-0 flex-col text-left"
            >
              <div className="flex aspect-square w-full items-center justify-center rounded-2xl border-[1.5px] border-tomato bg-background transition-colors group-active:bg-tomato-light">
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  xmlns="http://www.w3.org/2000/svg"
                  className="h-8 w-8 text-tomato"
                  aria-hidden="true"
                >
                  <path
                    d="M12 5V19M5 12H19"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                  />
                </svg>
              </div>
              <p className="mt-2.5 truncate text-[15px] font-bold leading-snug text-foreground">
                새 폴더
              </p>
            </button>

            <Link
              href="/folder/all"
              className="group flex min-w-0 flex-col"
            >
              <RecipeCover recipe={latestOverallRecipe} />
              <p className="mt-2.5 truncate text-[15px] font-bold leading-snug text-foreground">
                전체
              </p>
              <p className="mt-0.5 text-xs text-muted">
                레시피 {visibleRecipes.length}개
              </p>
            </Link>

            {visibleFolders.map((folder) => {
              const stats = folderStats.get(folder.id);
              const count = stats?.count ?? 0;
              const latestRecipe = stats?.latestRecipe ?? null;

              return (
                <Link
                  key={folder.id}
                  href={`/folder/${folder.id}`}
                  className="group flex min-w-0 flex-col"
                >
                  <RecipeCover recipe={latestRecipe} />
                  <p className="mt-2.5 truncate text-[15px] font-bold leading-snug text-foreground">
                    {folder.name}
                  </p>
                  <p className="mt-0.5 text-xs text-muted">
                    레시피 {count}개
                  </p>
                </Link>
              );
            })}
          </div>
        )}

        {!isLoading && visibleRecipes.length === 0 && (
          <div className="mt-10 flex flex-1 flex-col items-center justify-center pb-8 text-center">
            <p className="text-[15px] font-medium text-foreground">
              저장한 레시피가 아직 없어요
            </p>
            <p className="mt-1.5 text-sm text-muted">
              + 버튼을 눌러 유튜브 링크를 넣어 보세요
            </p>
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
        folders={visibleFolders}
        onClose={() => setIsImportOpen(false)}
        onSaved={(saved) => {
          setRecipes((prev) => [...[...saved].reverse(), ...prev]);
        }}
        onFolderCreated={(created) => {
          setFolders((prev) => [created, ...prev]);
        }}
      />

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

            <form onSubmit={handleCreateFolder} className="mt-4">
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
    </div>
  );
}
