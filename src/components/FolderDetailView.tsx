"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useAuth } from "@/components/AnonymousAuthProvider";
import { ImportRecipeFlow } from "@/components/ImportRecipeFlow";
import { RecipeCover } from "@/components/RecipeCover";
import {
  deleteUserFolder,
  fetchFolderById,
  fetchUserFolderRows,
  renameUserFolder,
} from "@/lib/folders";
import { fetchUserRecipes } from "@/lib/recipes";
import type { Folder, Recipe } from "@/types/recipe";

export function FolderDetailView() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { user, isReady } = useAuth();
  const folderParam = typeof params?.id === "string" ? params.id : "";
  const isNoneFolder = folderParam === "none";

  const [folder, setFolder] = useState<Folder | null>(null);
  const [folders, setFolders] = useState<Folder[]>([]);
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [isImportOpen, setIsImportOpen] = useState(false);

  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isRenameOpen, setIsRenameOpen] = useState(false);
  const [renameValue, setRenameValue] = useState("");
  const [isRenaming, setIsRenaming] = useState(false);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  const currentKey = user && folderParam ? `${user.id}:${folderParam}` : null;

  useEffect(() => {
    if (folderParam === "all") {
      router.replace("/");
      return;
    }

    if (!isReady || !user || !folderParam) {
      return;
    }

    let active = true;
    const key = `${user.id}:${folderParam}`;

    const folderPromise = isNoneFolder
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
  }, [isReady, user, folderParam, isNoneFolder, router]);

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
    if (isNoneFolder) {
      return allUserRecipes.filter((recipe) => !recipe.folder_id);
    }
    return allUserRecipes.filter((recipe) => recipe.folder_id === folderParam);
  }, [allUserRecipes, isNoneFolder, folderParam]);

  const title = isNoneFolder ? "폴더 없음" : (folder?.name ?? "");

  function handleOpenRename() {
    setIsMenuOpen(false);
    setRenameValue(folder?.name ?? "");
    setIsRenameOpen(true);
  }

  function handleOpenDelete() {
    setIsMenuOpen(false);
    setIsDeleteOpen(true);
  }

  async function handleConfirmRename(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = renameValue.trim();
    if (!user || !folder || !trimmed || isRenaming) {
      return;
    }

    setIsRenaming(true);
    try {
      const updated = await renameUserFolder({
        folderId: folder.id,
        userId: user.id,
        name: trimmed,
      });
      setFolder(updated);
      setFolders((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item)),
      );
      setIsRenameOpen(false);
    } catch (error) {
      console.error("Failed to rename folder:", error);
    } finally {
      setIsRenaming(false);
    }
  }

  async function handleConfirmDelete() {
    if (!user || !folder || isDeleting) {
      return;
    }

    setIsDeleting(true);
    try {
      await deleteUserFolder({
        folderId: folder.id,
        userId: user.id,
      });
      router.replace("/");
    } catch (error) {
      console.error("Failed to delete folder:", error);
      setIsDeleting(false);
      setIsDeleteOpen(false);
    }
  }

  return (
    <div className="relative flex flex-1 flex-col bg-background">
      <header className="px-5 pt-4 pb-5">
        <div className="flex items-center justify-between">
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

          {!isNoneFolder && !isLoading && folder && (
            <button
              type="button"
              onClick={() => setIsMenuOpen(true)}
              aria-label="폴더 메뉴"
              className="flex h-9 w-9 items-center justify-center rounded-full border border-line bg-background text-foreground"
            >
              <svg
                viewBox="0 0 24 24"
                fill="currentColor"
                xmlns="http://www.w3.org/2000/svg"
                className="h-5 w-5"
                aria-hidden="true"
              >
                <circle cx="6" cy="12" r="1.6" />
                <circle cx="12" cy="12" r="1.6" />
                <circle cx="18" cy="12" r="1.6" />
              </svg>
            </button>
          )}
        </div>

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
        defaultFolderId={isNoneFolder ? null : folderParam}
        onClose={() => setIsImportOpen(false)}
        onSaved={(saved) => {
          setRecipes((prev) => [...[...saved].reverse(), ...prev]);
        }}
        onFolderCreated={(created) => {
          setFolders((prev) => [created, ...prev]);
        }}
      />

      {isMenuOpen && (
        <div
          className="fixed inset-0 z-40 flex items-end justify-center bg-black/35"
          onClick={() => setIsMenuOpen(false)}
        >
          <div
            className="w-full max-w-[430px] rounded-t-2xl bg-background px-5 pt-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-[0_-8px_28px_rgba(31,26,23,0.12)]"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex flex-col divide-y divide-line">
              <button
                type="button"
                onClick={handleOpenRename}
                className="w-full py-3.5 text-center text-[15px] font-medium text-foreground"
              >
                폴더 이름 수정
              </button>
              <button
                type="button"
                onClick={handleOpenDelete}
                className="w-full py-3.5 text-center text-[15px] font-medium text-tomato"
              >
                폴더 삭제
              </button>
              <button
                type="button"
                onClick={() => setIsMenuOpen(false)}
                className="w-full py-3.5 text-center text-[15px] font-medium text-muted"
              >
                취소
              </button>
            </div>
          </div>
        </div>
      )}

      {isRenameOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 px-6"
          onClick={() => {
            if (!isRenaming) {
              setIsRenameOpen(false);
            }
          }}
        >
          <div
            className="w-full max-w-[320px] rounded-2xl bg-background p-6 shadow-lg"
            onClick={(event) => event.stopPropagation()}
          >
            <h2 className="text-base font-bold tracking-tight text-foreground">
              폴더 이름 수정
            </h2>

            <form onSubmit={handleConfirmRename} className="mt-4">
              <input
                type="text"
                value={renameValue}
                onChange={(event) => setRenameValue(event.target.value)}
                placeholder="폴더 이름"
                autoFocus
                disabled={isRenaming}
                className="w-full rounded-xl border border-line bg-background px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted focus:border-tomato focus:outline-none"
              />

              <div className="mt-4 flex gap-2.5">
                <button
                  type="button"
                  disabled={isRenaming}
                  onClick={() => setIsRenameOpen(false)}
                  className="flex-1 rounded-xl border border-line bg-background py-3 text-sm font-medium text-foreground disabled:opacity-40"
                >
                  취소
                </button>
                <button
                  type="submit"
                  disabled={!renameValue.trim() || isRenaming}
                  className="flex-1 rounded-xl bg-tomato py-3 text-sm font-semibold text-white disabled:opacity-40"
                >
                  저장
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {isDeleteOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 px-6"
          onClick={() => {
            if (!isDeleting) {
              setIsDeleteOpen(false);
            }
          }}
        >
          <div
            className="w-full max-w-[320px] rounded-2xl bg-background p-6 shadow-lg"
            onClick={(event) => event.stopPropagation()}
          >
            <p className="text-center text-[15px] font-semibold text-foreground">
              폴더를 삭제할까요?
            </p>
            <p className="mt-1.5 text-center text-sm text-muted">
              안에 있는 레시피는 삭제되지 않아요.
            </p>
            <div className="mt-5 flex gap-2.5">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setIsDeleteOpen(false)}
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
