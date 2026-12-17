"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/AnonymousAuthProvider";
import { FolderPicker } from "@/components/FolderPicker";
import {
  pickBestMatchingRecipe,
  useImportJobs,
} from "@/components/ImportJobsProvider";
import { fetchUserFolderRows } from "@/lib/folders";
import { openRecipe } from "@/lib/open-recipe";
import {
  copyExternalPhotoToStorage,
  deleteRecipePhotoByUrl,
  uploadRecipePhoto,
} from "@/lib/photo";
import {
  fetchUserRecipes,
  saveImageRecipes,
  saveImportedRecipes,
} from "@/lib/recipes";
import { track } from "@/lib/track";
import type { Folder, Recipe } from "@/types/recipe";

function looksLikeUrl(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed || /\s/.test(trimmed)) {
    return false;
  }
  return (
    /^https?:\/\//i.test(trimmed) ||
    /^(www\.|m\.|music\.)?(youtube\.com|youtu\.be|instagram\.com|tiktok\.com|vm\.tiktok\.com|vt\.tiktok\.com)\//i.test(
      trimmed,
    )
  );
}

function CheckIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 16 16"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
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
  );
}

// 12/1 검증 기간에는 이어 먹기만 재기 위해 링크 붙여넣기 말고 다른 입구와 폴더 고르기를 숨긴다.
const SHOW_EXTRA_INPUTS = false;
const SHOW_FOLDER_PICKER = false;

export function ImportRecipeFlow() {
  const router = useRouter();
  const { user } = useAuth();
  const {
    importJob,
    isImportModalOpen,
    importDefaultFolderId,
    recipesRevision,
    foldersRevision,
    closeImportModal,
    clearImportJob,
    startImportInputJob,
    startImportImagesJob,
    notifyRecipesSaved,
    notifyFolderCreated,
    startCourseMenuJob,
  } = useImportJobs();

  // 첫 끼를 담으면 다음 끼니 찾기를 뒤에서 바로 돌린다(12/8). 화면은 레시피 상세에 그대로 두고,
  // 찾은 메뉴는 상세에 작게만 보여 준다. 여러 개를 담았으면 첫 레시피 하나만. 하루 제한은 /api/course가 건다.
  function autoFindNextMeals(saved: Recipe[]) {
    const first = saved[0];
    if (!first || first.course_from || first.ingredients.length === 0) {
      return;
    }
    track("next_menus_start", {
      recipe_id: first.id,
      recipe: first.name ?? "",
      auto: true,
    });
    startCourseMenuJob({
      recipeId: first.id,
      name: first.name ?? "",
      ingredients: first.ingredients,
    });
  }

  const [inputText, setInputText] = useState("");
  const [existingRecipes, setExistingRecipes] = useState<Recipe[]>([]);
  const [folders, setFolders] = useState<Folder[]>([]);
  const [selectionOverride, setSelectionOverride] = useState<{
    jobId: number;
    indexes: Set<number>;
  } | null>(null);
  const [folderOverride, setFolderOverride] = useState<{
    jobId: number;
    folderId: string | null;
  } | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [existingLoadedKey, setExistingLoadedKey] = useState<string | null>(null);
  const [autoSaveJobId, setAutoSaveJobId] = useState<number | null>(null);
  const [savedToast, setSavedToast] = useState<{ recipeId: string; name: string } | null>(
    null,
  );

  useEffect(() => {
    if (!savedToast) {
      return;
    }
    const timer = window.setTimeout(() => setSavedToast(null), 5000);
    return () => window.clearTimeout(timer);
  }, [savedToast]);

  const imageInputRef = useRef<HTMLInputElement | null>(null);

  const importJobStatus = importJob?.status ?? null;
  useEffect(() => {
    // 창을 닫아 둔 채 다 읽어도 바로 담을 수 있게, 다 읽은 때에도 담은 레시피 목록을 불러 둔다.
    if ((!isImportModalOpen && importJobStatus !== "done") || !user) {
      return;
    }

    let active = true;
    Promise.all([fetchUserRecipes(user.id), fetchUserFolderRows(user.id)])
      .then(([recipeList, folderList]) => {
        if (active) {
          setExistingRecipes(recipeList);
          setFolders(folderList);
          setExistingLoadedKey(user.id);
        }
      })
      .catch((error) => {
        console.error("Failed to fetch recipes/folders for import:", error);
      });

    return () => {
      active = false;
    };
  }, [isImportModalOpen, importJobStatus, user, recipesRevision, foldersRevision]);

  const step = !importJob
    ? "sheet"
    : importJob.status === "reading"
      ? "reading"
      : importJob.status === "error"
        ? "error"
        : "select";

  const existingSourceUrlKeys = useMemo(() => {
    const keys = new Set<string>();
    for (const recipe of existingRecipes) {
      const sourceUrl = recipe.source_url ?? recipe.video_url;
      if (sourceUrl && recipe.name) {
        keys.add(`${sourceUrl}::${recipe.name.trim()}`);
      }
    }
    return keys;
  }, [existingRecipes]);

  const result = importJob?.result ?? null;

  const duplicateIndexes = useMemo(() => {
    const duplicates = new Set<number>();
    if (!result || result.mode !== "input" || !result.data.source_url) {
      return duplicates;
    }

    const sourceUrl = result.data.source_url;
    result.data.recipes.forEach((recipe, index) => {
      const key = `${sourceUrl}::${recipe.name.trim()}`;
      if (existingSourceUrlKeys.has(key)) {
        duplicates.add(index);
      }
    });

    return duplicates;
  }, [result, existingSourceUrlKeys]);

  const foundRecipes = useMemo(() => {
    if (!result) {
      return [];
    }
    return result.data.recipes;
  }, [result]);

  const selectableIndexes = useMemo(() => {
    return foundRecipes
      .map((_, index) => index)
      .filter((index) => !duplicateIndexes.has(index));
  }, [foundRecipes, duplicateIndexes]);

  // 메뉴 이름으로 찾은 영상에 레시피가 여러 개면, 그 메뉴 이름과 가장 맞는 하나만 고른다.
  const menuName = importJob?.preview?.menuName ?? "";
  const menuMatchIndex = useMemo(() => {
    if (!menuName || foundRecipes.length <= 1 || result?.mode !== "input") {
      return null;
    }
    const best = pickBestMatchingRecipe(result.data.recipes, menuName);
    const index = result.data.recipes.indexOf(best);
    return index >= 0 && selectableIndexes.includes(index) ? index : null;
  }, [menuName, foundRecipes, result, selectableIndexes]);

  const selectedIndexes = useMemo(() => {
    if (importJob && selectionOverride?.jobId === importJob.id) {
      return selectionOverride.indexes;
    }
    if (menuMatchIndex !== null) {
      return new Set<number>([menuMatchIndex]);
    }
    return new Set<number>(selectableIndexes);
  }, [importJob, selectionOverride, selectableIndexes, menuMatchIndex]);

  const selectedFolderId = useMemo(() => {
    if (importJob && folderOverride?.jobId === importJob.id) {
      return folderOverride.folderId;
    }
    return importJob?.defaultFolderId ?? importDefaultFolderId;
  }, [importJob, folderOverride, importDefaultFolderId]);

  const selectedCount = useMemo(() => {
    let count = 0;
    for (const index of selectedIndexes) {
      if (!duplicateIndexes.has(index)) {
        count += 1;
      }
    }
    return count;
  }, [selectedIndexes, duplicateIndexes]);

  // 다 읽으면 고르는 화면 없이 바로 내 코스에 담는다(창을 닫아 뒀어도). 이미 담은 레시피는 빼고.
  const shouldAutoSave =
    step === "select" &&
    Boolean(user) &&
    existingLoadedKey === user?.id &&
    result?.mode === "input" &&
    selectableIndexes.length > 0;
  const importJobId = importJob?.id ?? null;
  const showAutoSaving =
    step === "select" &&
    !saveError &&
    (shouldAutoSave || (importJobId !== null && autoSaveJobId === importJobId));

  useEffect(() => {
    if (!shouldAutoSave || importJobId === null || autoSaveJobId === importJobId) {
      return;
    }
    let active = true;
    queueMicrotask(() => {
      if (!active) {
        return;
      }
      setAutoSaveJobId(importJobId);
      void handleSave();
    });
    return () => {
      active = false;
    };
    // handleSave는 매 렌더마다 새로 만들어지지만, 작업 하나에 한 번만 부르면 된다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shouldAutoSave, importJobId, autoSaveJobId]);

  const allSelectableChecked =
    selectableIndexes.length > 0 &&
    selectableIndexes.every((index) => selectedIndexes.has(index));

  function handleDismissFinished() {
    setInputText("");
    setSaveError("");
    setIsSaving(false);
    setSelectionOverride(null);
    setFolderOverride(null);
    clearImportJob();
    closeImportModal();
  }

  function handleCloseSheet() {
    setInputText("");
    setSaveError("");
    closeImportModal();
  }

  function handleMinimizeReading() {
    closeImportModal();
  }

  async function handlePaste() {
    try {
      const clipboardText = await navigator.clipboard.readText();
      if (clipboardText) {
        setInputText(clipboardText.trim());
      }
    } catch {
      // Ignore clipboard permission denial silently
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = inputText.trim();
    if (!trimmed) {
      return;
    }
    setSaveError("");
    setSelectionOverride(null);
    setFolderOverride(null);
    startImportInputJob(trimmed, importDefaultFolderId);
  }

  function handleImageInputChange(event: ChangeEvent<HTMLInputElement>) {
    const fileList = event.target.files;
    const files = fileList ? Array.from(fileList) : [];
    event.target.value = "";
    if (files.length === 0) {
      return;
    }
    setSaveError("");
    setSelectionOverride(null);
    setFolderOverride(null);
    startImportImagesJob(
      files,
      importJob?.defaultFolderId ?? importDefaultFolderId,
    );
  }

  function handleRetry() {
    if (!importJob) {
      return;
    }
    setSaveError("");
    setSelectionOverride(null);
    if (importJob.mode === "image") {
      startImportImagesJob(
        importJob.selectedImageFiles,
        importJob.defaultFolderId,
      );
    } else {
      startImportInputJob(
        importJob.submittedInput,
        importJob.defaultFolderId,
        importJob.preview,
      );
    }
  }

  function handleToggleAll() {
    if (!importJob || selectableIndexes.length === 0) {
      return;
    }

    if (allSelectableChecked) {
      setSelectionOverride({ jobId: importJob.id, indexes: new Set() });
    } else {
      setSelectionOverride({
        jobId: importJob.id,
        indexes: new Set(selectableIndexes),
      });
    }
  }

  function handleToggleRecipe(index: number) {
    if (!importJob || duplicateIndexes.has(index)) {
      return;
    }

    const next = new Set(selectedIndexes);
    if (next.has(index)) {
      next.delete(index);
    } else {
      next.add(index);
    }
    setSelectionOverride({ jobId: importJob.id, indexes: next });
  }

  function handleChangeFolder(folderId: string | null) {
    if (!importJob) {
      return;
    }
    setFolderOverride({ jobId: importJob.id, folderId });
  }

  function showSavedToast(saved: Recipe[]) {
    const first = saved[0];
    if (first) {
      setSavedToast({ recipeId: first.id, name: first.name ?? "" });
    }
  }

  // 담은 레시피에서 바로 다음 끼니를 고를 수 있게 첫 레시피 상세로 보낸다.
  function openFirstSavedRecipe(saved: Recipe[]) {
    const first = saved[0];
    if (first) {
      openRecipe(router, first.id, { saved: true });
    }
  }

  async function handleSave() {
    if (!importJob || !result || selectedCount === 0 || isSaving) {
      return;
    }
    // 창을 열어 둔 사람은 담은 레시피로 데려가고, 닫아 둔 사람에게는 담았다고만 알린다.
    const shouldOpenAfterSave = isImportModalOpen;

    setIsSaving(true);
    setSaveError("");

    let uploadedPhotoUrl: string | null = null;

    try {
      if (result.mode === "input") {
        const recipesToSave = result.data.recipes.filter(
          (_, index) =>
            selectedIndexes.has(index) && !duplicateIndexes.has(index),
        );
        if (recipesToSave.length === 0) {
          setIsSaving(false);
          return;
        }

        if (result.data.thumbnail_url) {
          uploadedPhotoUrl = await copyExternalPhotoToStorage(
            result.data.thumbnail_url,
          );
        }

        const saved = await saveImportedRecipes({
          userId: user?.id,
          source: result.data.source,
          sourceUrl: result.data.source_url,
          videoUrl: result.data.video_url ?? null,
          videoId: result.data.video_id ?? null,
          photoUrl: uploadedPhotoUrl,
          folderId: selectedFolderId,
          recipes: recipesToSave,
        });
        notifyRecipesSaved(saved);
        autoFindNextMeals(saved);
        handleDismissFinished();
        if (shouldOpenAfterSave) {
          openFirstSavedRecipe(saved);
        } else {
          showSavedToast(saved);
        }
        return;
      }

      const recipesToSave = result.data.recipes.filter((_, index) =>
        selectedIndexes.has(index),
      );
      if (recipesToSave.length === 0) {
        setIsSaving(false);
        return;
      }

      const firstPhoto = importJob.selectedImageFiles[0];
      if (firstPhoto) {
        const uploaded = await uploadRecipePhoto(firstPhoto, user?.id);
        uploadedPhotoUrl = uploaded.publicUrl;
      }

      const saved = await saveImageRecipes({
        userId: user?.id,
        photoUrl: uploadedPhotoUrl,
        folderId: selectedFolderId,
        recipes: recipesToSave,
      });
      notifyRecipesSaved(saved);
      autoFindNextMeals(saved);
      handleDismissFinished();
      openFirstSavedRecipe(saved);
    } catch (error) {
      console.error("Failed to save recipes:", error);
      if (uploadedPhotoUrl) {
        void deleteRecipePhotoByUrl(uploadedPhotoUrl);
      }
      setSaveError("레시피를 저장하지 못했어요");
      setIsSaving(false);
    }
  }

  if (!isImportModalOpen) {
    return savedToast ? (
      <div
        className="pointer-events-none fixed inset-x-0 bottom-0 z-30 mx-auto w-full max-w-[430px]"
        style={{
          paddingLeft: "20px",
          paddingRight: "92px",
          paddingBottom: "calc(24px + env(safe-area-inset-bottom, 0px))",
        }}
      >
        <div className="flex min-h-[60px] items-center">
          <button
            type="button"
            onClick={() => {
              setSavedToast(null);
              openRecipe(router, savedToast.recipeId);
            }}
            className="pointer-events-auto flex max-w-full flex-col items-start rounded-full border border-line bg-background px-4 py-2.5 text-left shadow-[0_6px_18px_rgba(31,26,23,0.12)] transition-transform active:scale-[0.98]"
          >
            <span className="truncate text-xs font-semibold text-foreground">
              먹고 싶은 것에 담았어요
            </span>
            <span className="mt-0.5 max-w-full truncate text-[11px] text-muted">
              {savedToast.name}
            </span>
          </button>
        </div>
      </div>
    ) : null;
  }

  return (
    <>
      <input
        ref={imageInputRef}
        type="file"
        accept="image/*"
        multiple
        onChange={handleImageInputChange}
        className="hidden"
      />

      {step === "sheet" && (
        <div
          className="fixed inset-0 z-40 flex items-end justify-center bg-black/35"
          onClick={handleCloseSheet}
        >
          <div
            className="w-full max-w-[430px] rounded-t-2xl bg-background px-5 pt-6 pb-[max(2rem,env(safe-area-inset-bottom))] shadow-[0_-8px_28px_rgba(31,26,23,0.12)]"
            onClick={(event) => event.stopPropagation()}
          >
            <h2 className="text-lg font-bold tracking-tight text-foreground">
              레시피 가져오기
            </h2>

            <form
              onSubmit={handleSubmit}
              className="mt-4 flex flex-col gap-3.5"
            >
              <div className="flex items-start gap-2 rounded-xl border border-line bg-background px-3.5 py-2.5 focus-within:border-point">
                <textarea
                  rows={3}
                  value={inputText}
                  onChange={(event) => setInputText(event.target.value)}
                  placeholder="링크나 레시피 글을 붙여넣어 주세요"
                  autoFocus
                  className="min-w-0 flex-1 resize-none bg-transparent text-sm leading-relaxed text-foreground placeholder:text-muted focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handlePaste}
                  className="mt-0.5 shrink-0 text-sm font-semibold text-point-ink"
                >
                  붙여넣기
                </button>
              </div>

              <button
                type="submit"
                disabled={!inputText.trim()}
                className="w-full rounded-xl bg-point py-3.5 text-[15px] font-semibold text-white transition-opacity disabled:opacity-40"
              >
                레시피 읽기
              </button>
            </form>

            {SHOW_EXTRA_INPUTS && (
            <>
            <div className="my-4 flex items-center gap-3">
              <div className="h-px flex-1 bg-line" />
              <span className="text-xs text-muted">또는</span>
              <div className="h-px flex-1 bg-line" />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => imageInputRef.current?.click()}
                className="w-full rounded-xl border border-line bg-background py-3 text-sm font-medium text-foreground"
              >
                사진으로 추가
              </button>
              <button
                type="button"
                onClick={() => {
                  const targetUrl = importDefaultFolderId
                    ? `/recipe/new?folderId=${encodeURIComponent(importDefaultFolderId)}`
                    : "/recipe/new";
                  handleCloseSheet();
                  router.push(targetUrl);
                }}
                className="w-full rounded-xl border border-line bg-background py-3 text-sm font-medium text-foreground"
              >
                직접 입력
              </button>
            </div>
            </>
            )}
          </div>
        </div>
      )}

      {(step === "reading" || showAutoSaving) && importJob && (
        <div className="fixed inset-0 z-40 flex justify-center bg-background">
          <div className="flex h-full w-full max-w-[430px] flex-col bg-background">
            <header className="flex items-center px-5 py-4">
              <button
                type="button"
                onClick={handleMinimizeReading}
                className="text-sm font-medium text-foreground"
              >
                닫기
              </button>
            </header>

            <main className="flex flex-1 flex-col items-center justify-center px-7 pb-20 text-center">
              {importJob.preview && (
                <div className="relative mb-7 aspect-video w-full overflow-hidden rounded-2xl bg-placeholder">
                  <Image
                    src={importJob.preview.thumbnailUrl}
                    alt=""
                    fill
                    sizes="(max-width: 430px) 100vw, 380px"
                    className="object-cover"
                    priority
                  />
                </div>
              )}
              <h2 className="text-lg font-bold tracking-tight text-foreground">
                {showAutoSaving ? "레시피를 담고 있어요" : "레시피를 읽고 있어요"}
              </h2>

              <div className="mt-6 h-2 w-full overflow-hidden rounded-full bg-placeholder">
                <div
                  className="h-full rounded-full bg-point transition-[width] duration-150 ease-out"
                  style={{
                    width: `${showAutoSaving ? 100 : Math.round(importJob.progress)}%`,
                  }}
                />
              </div>

              <p
                className={`mt-4 w-full text-muted ${
                  importJob.preview
                    ? "line-clamp-2 text-sm leading-snug"
                    : "truncate text-xs"
                }`}
              >
                {importJob.preview
                  ? importJob.preview.title
                  : importJob.mode === "image"
                  ? `사진 ${importJob.selectedImageFiles.length}장`
                  : looksLikeUrl(importJob.submittedInput)
                    ? importJob.submittedInput
                    : "붙여넣은 글"}
              </p>

              {!showAutoSaving && (
                <p className="mt-8 text-sm leading-relaxed text-muted">
                  다른 화면을 봐도 괜찮아요.
                  <br />
                  다 되면 먹고 싶은 것에 들어가 있어요.
                </p>
              )}
            </main>
          </div>
        </div>
      )}

      {step === "error" && importJob && (
        <div className="fixed inset-0 z-40 flex justify-center bg-background">
          <div className="flex h-full w-full max-w-[430px] flex-col bg-background">
            <header className="flex items-center px-4 py-4">
              <button
                type="button"
                onClick={handleDismissFinished}
                aria-label="닫기"
                className="flex h-10 w-10 items-center justify-center rounded-full text-foreground"
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  xmlns="http://www.w3.org/2000/svg"
                  className="h-5 w-5"
                  aria-hidden="true"
                >
                  <path
                    d="M6 6L18 18M18 6L6 18"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                  />
                </svg>
              </button>
            </header>

            <main className="flex flex-1 flex-col items-center justify-center px-7 pb-20 text-center">
              <p className="text-[15px] font-medium leading-relaxed text-foreground">
                {importJob.errorMessage}
              </p>

              <div className="mt-6 flex w-full flex-col gap-2.5">
                {SHOW_EXTRA_INPUTS && importJob.suggestPhotoOnError && (
                  <button
                    type="button"
                    onClick={() => imageInputRef.current?.click()}
                    className="w-full rounded-xl bg-point py-3.5 text-[15px] font-semibold text-white"
                  >
                    사진으로 추가
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleRetry}
                  className={`w-full rounded-xl py-3.5 text-[15px] font-semibold ${
                    SHOW_EXTRA_INPUTS && importJob.suggestPhotoOnError
                      ? "border border-line bg-background text-foreground"
                      : "bg-point text-white"
                  }`}
                >
                  다시 시도
                </button>
                <button
                  type="button"
                  onClick={handleDismissFinished}
                  className="w-full rounded-xl border border-line bg-background py-3.5 text-[15px] font-medium text-foreground"
                >
                  닫기
                </button>
              </div>
            </main>
          </div>
        </div>
      )}

      {step === "select" && !showAutoSaving && importJob && (
        <div className="fixed inset-0 z-40 flex justify-center bg-background">
          <div className="flex h-full w-full max-w-[430px] flex-col bg-background">
            <header className="flex items-center px-4 pt-4 pb-2">
              <button
                type="button"
                onClick={handleDismissFinished}
                aria-label="닫기"
                disabled={isSaving}
                className="flex h-10 w-10 items-center justify-center rounded-full text-foreground disabled:opacity-40"
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  xmlns="http://www.w3.org/2000/svg"
                  className="h-5 w-5"
                  aria-hidden="true"
                >
                  <path
                    d="M6 6L18 18M18 6L6 18"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                  />
                </svg>
              </button>
            </header>

            <div className="px-5 pt-2 pb-4">
              <h2 className="text-xl font-bold tracking-tight text-foreground">
                레시피를 {foundRecipes.length}개 찾았어요
              </h2>

              <div className="mt-5 flex items-center justify-between border-b border-line pb-3.5">
                <button
                  type="button"
                  onClick={handleToggleAll}
                  disabled={selectableIndexes.length === 0 || isSaving}
                  className="flex items-center gap-3 text-sm font-medium text-foreground disabled:opacity-40"
                >
                  <span
                    className={`flex h-5 w-5 items-center justify-center rounded-md border transition-colors ${
                      allSelectableChecked
                        ? "border-point bg-point text-white"
                        : "border-line bg-background text-transparent"
                    }`}
                  >
                    <CheckIcon className="h-3.5 w-3.5" />
                  </span>
                  <span>모두 선택</span>
                </button>

                <span className="text-sm text-muted">
                  {selectedCount}개 선택됨
                </span>
              </div>
            </div>

            <main className="flex-1 overflow-y-auto px-5">
              <ul className="divide-y divide-line">
                {foundRecipes.map((recipe, index) => {
                  const isDuplicate = duplicateIndexes.has(index);
                  const isChecked = !isDuplicate && selectedIndexes.has(index);
                  const previewIngredients = recipe.ingredients
                    .slice(0, 3)
                    .map((item) => item.name)
                    .join(", ");

                  return (
                    <li key={`${recipe.name}-${index}`}>
                      <button
                        type="button"
                        onClick={() => handleToggleRecipe(index)}
                        disabled={isDuplicate || isSaving}
                        className="flex w-full items-start gap-3 py-4 text-left disabled:cursor-not-allowed"
                      >
                        <span
                          className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors ${
                            isDuplicate
                              ? "border-line bg-placeholder text-muted"
                              : isChecked
                                ? "border-point bg-point text-white"
                                : "border-line bg-background text-transparent"
                          }`}
                        >
                          <CheckIcon className="h-3.5 w-3.5" />
                        </span>

                        <div className="min-w-0 flex-1">
                          <p
                            className={`break-words text-[15px] font-medium leading-snug ${
                              isDuplicate ? "text-muted" : "text-foreground"
                            }`}
                          >
                            {recipe.name}
                          </p>
                          <p className="mt-1 truncate text-xs text-muted">
                            {isDuplicate
                              ? "이미 저장된 레시피예요"
                              : previewIngredients}
                          </p>
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </main>

            <footer className="border-t border-line bg-background px-5 pt-4 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
              {SHOW_FOLDER_PICKER && (
              <div className="mb-4">
                <FolderPicker
                  folders={folders}
                  value={selectedFolderId}
                  onChange={handleChangeFolder}
                  onFolderCreated={(created) => {
                    setFolders((prev) => [created, ...prev]);
                    notifyFolderCreated(created);
                  }}
                  disabled={isSaving}
                />
              </div>
              )}
              {saveError && (
                <p className="mb-2.5 text-center text-xs text-point-ink">
                  {saveError}
                </p>
              )}
              <button
                type="button"
                onClick={() => void handleSave()}
                disabled={selectedCount === 0 || isSaving}
                className="w-full rounded-xl bg-point py-3.5 text-[15px] font-semibold text-white transition-opacity disabled:opacity-40"
              >
                저장
              </button>
            </footer>
          </div>
        </div>
      )}
    </>
  );
}
