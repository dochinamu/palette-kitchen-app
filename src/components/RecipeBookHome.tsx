"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { fredoka } from "@/app/fonts";
import { AccountSheet } from "@/components/AccountSheet";
import { useAuth } from "@/components/AnonymousAuthProvider";
import { CourseSequence } from "@/components/CourseSequence";
import { FloatingAddButton } from "@/components/FloatingAddButton";
import { FolderCover } from "@/components/FolderCover";
import { useImportJobs } from "@/components/ImportJobsProvider";
import { RecipeCover } from "@/components/RecipeCover";
import {
  getBrowserEnvServerSnapshot,
  getBrowserEnvSnapshot,
  subscribeBrowserEnv,
} from "@/lib/browser-env";
import { buildCourseTrees, flattenCourseTree } from "@/lib/course-tree";
import { createUserFolder, fetchUserFolderRows } from "@/lib/folders";
import { parseOAuthErrorFromUrl } from "@/lib/oauth-error";
import { fetchUserRecipes } from "@/lib/recipes";
import type { Folder, Recipe } from "@/types/recipe";

type HomeTab = "cookbooks" | "courses" | "all";

const HOME_TAB_STORAGE_KEY = "palette-kitchen:home-tab";
const HOME_TAB_CHANGE_EVENT = "palette-kitchen:home-tab-change";
const HOME_SEARCH_STORAGE_KEY = "palette-kitchen:home-search";
const HOME_SEARCH_CHANGE_EVENT = "palette-kitchen:home-search-change";
const HOME_GUIDE_DISMISSED_KEY = "pk-home-guide-dismissed";
const HOME_GUIDE_DISMISSED_EVENT = "palette-kitchen:home-guide-dismissed";

interface HomeSearchState {
  isSearching: boolean;
  query: string;
}

const DEFAULT_HOME_SEARCH: HomeSearchState = { isSearching: false, query: "" };
let cachedSearchRaw: string | null = null;
let cachedSearchState: HomeSearchState = DEFAULT_HOME_SEARCH;

function subscribeHomeSearch(callback: () => void) {
  window.addEventListener(HOME_SEARCH_CHANGE_EVENT, callback);
  return () => {
    window.removeEventListener(HOME_SEARCH_CHANGE_EVENT, callback);
  };
}

function getHomeSearchSnapshot(): HomeSearchState {
  try {
    const raw = window.sessionStorage.getItem(HOME_SEARCH_STORAGE_KEY);
    if (!raw) {
      cachedSearchRaw = null;
      cachedSearchState = DEFAULT_HOME_SEARCH;
      return DEFAULT_HOME_SEARCH;
    }
    if (raw === cachedSearchRaw) {
      return cachedSearchState;
    }
    const parsed = JSON.parse(raw) as Partial<HomeSearchState>;
    cachedSearchRaw = raw;
    cachedSearchState = {
      isSearching: Boolean(parsed.isSearching),
      query: typeof parsed.query === "string" ? parsed.query : "",
    };
    return cachedSearchState;
  } catch {
    return DEFAULT_HOME_SEARCH;
  }
}

function getHomeSearchServerSnapshot(): HomeSearchState {
  return DEFAULT_HOME_SEARCH;
}

function writeHomeSearchState(next: HomeSearchState) {
  try {
    if (!next.isSearching && !next.query) {
      window.sessionStorage.removeItem(HOME_SEARCH_STORAGE_KEY);
    } else {
      window.sessionStorage.setItem(HOME_SEARCH_STORAGE_KEY, JSON.stringify(next));
    }
  } catch {
    // Ignore storage errors
  }
  window.dispatchEvent(new Event(HOME_SEARCH_CHANGE_EVENT));
}

function subscribeHomeTab(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(HOME_TAB_CHANGE_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(HOME_TAB_CHANGE_EVENT, callback);
  };
}

function getHomeTabSnapshot(): HomeTab {
  try {
    const stored = window.localStorage.getItem(HOME_TAB_STORAGE_KEY);
    if (stored === "courses") {
      return "courses";
    }
    return "all";
  } catch {
    return "all";
  }
}

function getHomeTabServerSnapshot(): HomeTab {
  return "all";
}

function subscribeHomeGuideDismissed(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(HOME_GUIDE_DISMISSED_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(HOME_GUIDE_DISMISSED_EVENT, callback);
  };
}

function getHomeGuideDismissedSnapshot(): boolean {
  try {
    return window.localStorage.getItem(HOME_GUIDE_DISMISSED_KEY) === "1";
  } catch {
    return false;
  }
}

function getHomeGuideDismissedServerSnapshot(): boolean {
  return true;
}

function normalizeSearchText(text: string): string {
  return text.replace(/\s+/g, "").toLowerCase();
}

export function RecipeBookHome() {
  const router = useRouter();
  const { user, isReady } = useAuth();
  const userId = user?.id ?? null;
  const { openImportSheet, recipesRevision, foldersRevision } = useImportJobs();
  const activeTab = useSyncExternalStore(
    subscribeHomeTab,
    getHomeTabSnapshot,
    getHomeTabServerSnapshot,
  );
  const browserEnv = useSyncExternalStore(
    subscribeBrowserEnv,
    getBrowserEnvSnapshot,
    getBrowserEnvServerSnapshot,
  );
  const isHomeGuideDismissed = useSyncExternalStore(
    subscribeHomeGuideDismissed,
    getHomeGuideDismissedSnapshot,
    getHomeGuideDismissedServerSnapshot,
  );
  const showHomeGuideBanner =
    (browserEnv.isIOS || browserEnv.isAndroid) &&
    browserEnv.inAppBrowser === null &&
    !browserEnv.isStandalone &&
    !isHomeGuideDismissed;

  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [folders, setFolders] = useState<Folder[]>([]);
  const [loadedUserId, setLoadedUserId] = useState<string | null>(null);

  const { isSearching, query: searchQuery } = useSyncExternalStore(
    subscribeHomeSearch,
    getHomeSearchSnapshot,
    getHomeSearchServerSnapshot,
  );
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const [isNewFolderOpen, setIsNewFolderOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [isCreatingFolder, setIsCreatingFolder] = useState(false);
  const [isAccountSheetOpen, setIsAccountSheetOpen] = useState(false);
  const [accountErrorMessage, setAccountErrorMessage] = useState("");

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) {
        return;
      }
      const parsed = parseOAuthErrorFromUrl(window.location.href);
      if (!parsed) {
        return;
      }
      setAccountErrorMessage(parsed.message);
      setIsAccountSheetOpen(true);
      router.replace(parsed.cleanHref);
    });
    return () => {
      active = false;
    };
  }, [router]);

  useEffect(() => {
    if (!isReady || !userId) {
      return;
    }

    let active = true;
    Promise.all([fetchUserRecipes(userId), fetchUserFolderRows(userId)])
      .then(([recipeList, folderList]) => {
        if (active) {
          setRecipes(recipeList);
          setFolders(folderList);
          setLoadedUserId(userId);
        }
      })
      .catch((error) => {
        console.error("Failed to fetch home data:", error);
        if (active) {
          setLoadedUserId(userId);
        }
      });

    return () => {
      active = false;
    };
  }, [isReady, userId, recipesRevision, foldersRevision]);

  const isLoading = !isReady || (Boolean(userId) && loadedUserId !== userId);
  const visibleRecipes = useMemo(
    () => (user ? recipes : []),
    [user, recipes],
  );
  const visibleFolders = useMemo(
    () => (user ? folders : []),
    [user, folders],
  );

  const folderRecipesMap = useMemo(() => {
    const map = new Map<string, Recipe[]>();
    for (const recipe of visibleRecipes) {
      if (!recipe.folder_id) {
        continue;
      }
      const list = map.get(recipe.folder_id);
      if (list) {
        list.push(recipe);
      } else {
        map.set(recipe.folder_id, [recipe]);
      }
    }
    return map;
  }, [visibleRecipes]);

  const uncategorizedRecipes = useMemo(
    () => visibleRecipes.filter((recipe) => !recipe.folder_id),
    [visibleRecipes],
  );

  const courseTrees = useMemo(
    () => buildCourseTrees(visibleRecipes),
    [visibleRecipes],
  );

  const normalizedQuery = useMemo(
    () => normalizeSearchText(searchQuery),
    [searchQuery],
  );

  const searchResults = useMemo(() => {
    if (!normalizedQuery) {
      return visibleRecipes;
    }

    const nameMatches: Recipe[] = [];
    const ingredientMatches: Recipe[] = [];

    for (const recipe of visibleRecipes) {
      const normalizedName = normalizeSearchText(recipe.name ?? "");
      if (normalizedName.includes(normalizedQuery)) {
        nameMatches.push(recipe);
        continue;
      }

      const hasIngredientMatch = recipe.ingredients.some((item) =>
        normalizeSearchText(item.name).includes(normalizedQuery),
      );
      if (hasIngredientMatch) {
        ingredientMatches.push(recipe);
      }
    }

    return [...nameMatches, ...ingredientMatches];
  }, [visibleRecipes, normalizedQuery]);

  function handleCancelSearch() {
    writeHomeSearchState(DEFAULT_HOME_SEARCH);
    searchInputRef.current?.blur();
  }

  function handleDismissHomeGuideBanner() {
    try {
      window.localStorage.setItem(HOME_GUIDE_DISMISSED_KEY, "1");
    } catch {
      // Ignore storage errors
    }
    window.dispatchEvent(new Event(HOME_GUIDE_DISMISSED_EVENT));
  }

  function handleSelectTab(nextTab: HomeTab) {
    try {
      window.localStorage.setItem(HOME_TAB_STORAGE_KEY, nextTab);
    } catch {
      // Ignore storage errors
    }
    window.dispatchEvent(new Event(HOME_TAB_CHANGE_EVENT));
    if (isSearching) {
      handleCancelSearch();
    }
  }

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
      <header className="px-5 pt-7 pb-4">
        <div className="flex items-center justify-between gap-3">
          <h1
            className={`${fredoka.className} text-[30px] leading-tight font-semibold tracking-tight text-[#D9483D]`}
          >
            Palette Kitchen
          </h1>
          <button
            type="button"
            onClick={() => {
              setAccountErrorMessage("");
              setIsAccountSheetOpen(true);
            }}
            aria-label="계정"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-line bg-background text-foreground"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              className="h-5 w-5"
              aria-hidden="true"
            >
              <circle
                cx="12"
                cy="8.5"
                r="3.5"
                stroke="currentColor"
                strokeWidth="1.8"
              />
              <path
                d="M5.5 19C6.8 15.9 9.2 14.5 12 14.5C14.8 14.5 17.2 15.9 18.5 19"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
              />
            </svg>
          </button>
        </div>

        {showHomeGuideBanner && (
          <div className="mt-3 flex items-center rounded-xl bg-placeholder pr-1.5">
            <Link
              href="/guide/home-screen"
              className="flex min-w-0 flex-1 items-center justify-between gap-2 py-2.5 pr-1 pl-3.5 text-xs font-medium text-foreground"
            >
              <span className="truncate">홈 화면에 아이콘 추가하기</span>
              <svg
                viewBox="0 0 24 24"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
                className="h-4 w-4 shrink-0 text-muted"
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
            <button
              type="button"
              onClick={handleDismissHomeGuideBanner}
              aria-label="닫기"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-muted"
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
                className="h-3.5 w-3.5"
                aria-hidden="true"
              >
                <path
                  d="M7 7L17 17M17 7L7 17"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
              </svg>
            </button>
          </div>
        )}

        <nav
          aria-label="홈 탭"
          className="mt-4 flex items-center gap-6 border-b border-line"
        >
          <button
            type="button"
            onClick={() => handleSelectTab("all")}
            className={`relative pb-2.5 text-[15px] transition-colors ${
              activeTab === "all"
                ? "font-bold text-foreground"
                : "font-medium text-muted"
            }`}
          >
            전체
            {activeTab === "all" && (
              <span className="absolute right-0 bottom-0 left-0 h-[2px] rounded-full bg-tomato" />
            )}
          </button>

          <button
            type="button"
            onClick={() => handleSelectTab("courses")}
            className={`relative pb-2.5 text-[15px] transition-colors ${
              activeTab === "courses"
                ? "font-bold text-foreground"
                : "font-medium text-muted"
            }`}
          >
            코스
            {activeTab === "courses" && (
              <span className="absolute right-0 bottom-0 left-0 h-[2px] rounded-full bg-tomato" />
            )}
          </button>
        </nav>

        <div className="mt-4 flex items-center gap-2.5">
          <div className="flex min-w-0 flex-1 items-center gap-2 rounded-full border border-transparent bg-placeholder px-3.5 py-2.5 transition-colors focus-within:border-line focus-within:bg-background">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              className="h-4 w-4 shrink-0 text-muted"
              aria-hidden="true"
            >
              <circle
                cx="11"
                cy="11"
                r="7"
                stroke="currentColor"
                strokeWidth="2"
              />
              <path
                d="M16.5 16.5L21 21"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              />
            </svg>
            <input
              ref={searchInputRef}
              type="search"
              value={searchQuery}
              onFocus={() =>
                writeHomeSearchState({ isSearching: true, query: searchQuery })
              }
              onClick={() =>
                writeHomeSearchState({ isSearching: true, query: searchQuery })
              }
              onChange={(event) => {
                writeHomeSearchState({
                  isSearching: true,
                  query: event.target.value,
                });
              }}
              placeholder="레시피나 재료 검색"
              className="min-w-0 flex-1 bg-transparent text-sm text-foreground placeholder:text-muted focus:outline-none"
            />
          </div>

          {isSearching && (
            <button
              type="button"
              onClick={handleCancelSearch}
              className="shrink-0 px-1 py-1.5 text-sm font-medium text-foreground"
            >
              취소
            </button>
          )}
        </div>
      </header>

      <main className="flex flex-1 flex-col px-5 pt-1 pb-[calc(100px+env(safe-area-inset-bottom,0px))]">
        {isLoading ? (
          activeTab === "courses" ? (
            <div className="flex flex-col gap-7">
              {Array.from({ length: 2 }).map((_, index) => (
                <div key={index} className="flex flex-col">
                  <div className="aspect-[4/3] w-full animate-pulse rounded-2xl bg-placeholder" />
                  <div className="mt-3 h-4 w-1/2 animate-pulse rounded bg-placeholder" />
                  <div className="mt-1.5 h-3 w-12 animate-pulse rounded bg-placeholder" />
                </div>
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-x-3.5 gap-y-5">
              {Array.from({ length: 4 }).map((_, index) => (
                <div key={index} className="flex flex-col">
                  <div
                    className={`${
                      activeTab === "all" ? "aspect-[4/3] rounded-xl" : "aspect-square rounded-2xl"
                    } w-full animate-pulse bg-placeholder`}
                  />
                  <div className="mt-2.5 h-4 w-2/3 animate-pulse rounded bg-placeholder" />
                  {activeTab === "cookbooks" && (
                    <div className="mt-1.5 h-3 w-1/3 animate-pulse rounded bg-placeholder" />
                  )}
                </div>
              ))}
            </div>
          )
        ) : isSearching ? (
          searchResults.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center pb-16 text-center">
              <p className="text-[15px] font-medium text-foreground">
                검색 결과가 없어요
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-x-3.5 gap-y-5">
              {searchResults.map((recipe) => (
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
          )
        ) : activeTab === "courses" ? (
          courseTrees.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center pb-16 text-center">
              <p className="text-[15px] font-medium text-foreground">
                아직 같은 재료로 차린 끼니가 없어요
              </p>
              <p className="mt-1.5 text-sm text-muted">
                레시피에서 이 재료로 다음 끼니 차리기를 눌러 보세요
              </p>
            </div>
          ) : (
            <div className="flex flex-col gap-7">
              {courseTrees.map((tree) => (
                <section key={tree.root.recipe.id} className="min-w-0">
                  <div className="flex items-baseline justify-between gap-3">
                    <h2 className="min-w-0 truncate text-sm font-bold tracking-tight text-foreground">
                      {tree.root.recipe.name} 코스
                    </h2>
                    <span className="shrink-0 text-xs text-muted">
                      {flattenCourseTree(tree).length}끼
                    </span>
                  </div>
                  <div className="mt-3">
                    <CourseSequence tree={tree} />
                  </div>
                </section>
              ))}
            </div>
          )
        ) : activeTab === "all" ? (
          visibleRecipes.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center pb-16 text-center">
              <p className="text-[15px] font-medium text-foreground">
                저장한 레시피가 아직 없어요
              </p>
              <p className="mt-1.5 text-sm text-muted">
                + 버튼을 눌러 링크를 넣어 보세요
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-x-3.5 gap-y-5">
              {visibleRecipes.map((recipe) => (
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
          )
        ) : (
          <>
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

              {uncategorizedRecipes.length > 0 && (
                <Link
                  href="/folder/none"
                  className="group flex min-w-0 flex-col"
                >
                  <FolderCover recipes={uncategorizedRecipes} />
                  <p className="mt-2.5 truncate text-[15px] font-bold leading-snug text-foreground">
                    폴더 없음
                  </p>
                  <p className="mt-0.5 text-xs text-muted">
                    레시피 {uncategorizedRecipes.length}개
                  </p>
                </Link>
              )}

              {visibleFolders.map((folder) => {
                const folderRecipes = folderRecipesMap.get(folder.id) ?? [];

                return (
                  <Link
                    key={folder.id}
                    href={`/folder/${folder.id}`}
                    className="group flex min-w-0 flex-col"
                  >
                    <FolderCover recipes={folderRecipes} />
                    <p className="mt-2.5 truncate text-[15px] font-bold leading-snug text-foreground">
                      {folder.name}
                    </p>
                    <p className="mt-0.5 text-xs text-muted">
                      레시피 {folderRecipes.length}개
                    </p>
                  </Link>
                );
              })}
            </div>

            {visibleRecipes.length === 0 && (
              <div className="mt-10 flex flex-1 flex-col items-center justify-center pb-8 text-center">
                <p className="text-[15px] font-medium text-foreground">
                  먹고 싶은 한 끼부터 담아 보세요
                </p>
                <p className="mt-1.5 text-sm text-muted">
                  + 버튼을 눌러 링크를 넣어 보세요
                </p>
              </div>
            )}
          </>
        )}
      </main>

      {!isSearching && (
        <FloatingAddButton
          onClick={() => openImportSheet({ defaultFolderId: null })}
        />
      )}

      <AccountSheet
        isOpen={isAccountSheetOpen}
        onClose={() => setIsAccountSheetOpen(false)}
        hasRecipes={visibleRecipes.length > 0}
        errorMessage={accountErrorMessage}
        onErrorMessageChange={setAccountErrorMessage}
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
