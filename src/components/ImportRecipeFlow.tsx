"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/AnonymousAuthProvider";
import { FolderPicker } from "@/components/FolderPicker";
import {
  copyExternalPhotoToStorage,
  deleteRecipePhotoByUrl,
  resizeImageToMaxSide,
  uploadRecipePhoto,
} from "@/lib/photo";
import { saveImageRecipes, saveImportedRecipes } from "@/lib/recipes";
import { getSupabaseAccessToken } from "@/lib/supabase";
import type {
  Folder,
  ImportApiResponse,
  ReadImageRecipesResponse,
  Recipe,
} from "@/types/recipe";

type FlowStep = "sheet" | "reading" | "error" | "select";
type ImportMode = "input" | "image";

type ImportResult =
  | {
      mode: "input";
      data: ImportApiResponse;
    }
  | {
      mode: "image";
      data: ReadImageRecipesResponse;
    };

interface ImportRecipeFlowProps {
  isOpen: boolean;
  existingRecipes: Recipe[];
  folders: Folder[];
  defaultFolderId?: string | null;
  initialInput?: string;
  courseFromRecipeId?: string | null;
  onClose: () => void;
  onSaved: (saved: Recipe[]) => void;
  onFolderCreated?: (folder: Folder) => void;
}

const PROGRESS_DURATION_MS = 10_000;
const MAX_WAITING_PROGRESS = 90;
const MAX_IMPORT_IMAGES = 5;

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

export function ImportRecipeFlow({
  isOpen,
  existingRecipes,
  folders,
  defaultFolderId = null,
  initialInput,
  courseFromRecipeId = null,
  onClose,
  onSaved,
  onFolderCreated,
}: ImportRecipeFlowProps) {
  const router = useRouter();
  const { user } = useAuth();
  const [step, setStep] = useState<FlowStep>("sheet");
  const [mode, setMode] = useState<ImportMode>("input");
  const [inputText, setInputText] = useState("");
  const [submittedInput, setSubmittedInput] = useState("");
  const [selectedImageFiles, setSelectedImageFiles] = useState<File[]>([]);
  const [progress, setProgress] = useState(0);
  const [errorMessage, setErrorMessage] = useState("");
  const [suggestPhotoOnError, setSuggestPhotoOnError] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [selectedIndexes, setSelectedIndexes] = useState<Set<number>>(
    () => new Set(),
  );
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(
    defaultFolderId,
  );
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState("");

  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const progressTimerRef = useRef<number | null>(null);
  const finishTimerRef = useRef<number | null>(null);
  const hasAutoStartedRef = useRef(false);
  const startReadingInputRef = useRef<(targetInput: string) => Promise<void>>(
    async () => {},
  );

  const clearTimers = useCallback(() => {
    if (progressTimerRef.current !== null) {
      window.clearInterval(progressTimerRef.current);
      progressTimerRef.current = null;
    }
    if (finishTimerRef.current !== null) {
      window.clearTimeout(finishTimerRef.current);
      finishTimerRef.current = null;
    }
  }, []);

  const resetAndClose = useCallback(() => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    clearTimers();
    hasAutoStartedRef.current = false;
    setStep("sheet");
    setMode("input");
    setInputText("");
    setSubmittedInput("");
    setSelectedImageFiles([]);
    setProgress(0);
    setErrorMessage("");
    setSuggestPhotoOnError(false);
    setResult(null);
    setSelectedIndexes(new Set());
    setSelectedFolderId(defaultFolderId);
    setIsSaving(false);
    setSaveError("");
    onClose();
  }, [clearTimers, defaultFolderId, onClose]);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
      clearTimers();
    };
  }, [clearTimers]);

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

  const selectedCount = useMemo(() => {
    let count = 0;
    for (const index of selectedIndexes) {
      if (!duplicateIndexes.has(index)) {
        count += 1;
      }
    }
    return count;
  }, [selectedIndexes, duplicateIndexes]);

  const allSelectableChecked =
    selectableIndexes.length > 0 &&
    selectableIndexes.every((index) => selectedIndexes.has(index));

  function startProgressBar() {
    setProgress(0);
    const startedAt = Date.now();
    progressTimerRef.current = window.setInterval(() => {
      const elapsed = Date.now() - startedAt;
      const ratio = Math.min(elapsed / PROGRESS_DURATION_MS, 1);
      setProgress(ratio * MAX_WAITING_PROGRESS);
      if (ratio >= 1 && progressTimerRef.current !== null) {
        window.clearInterval(progressTimerRef.current);
        progressTimerRef.current = null;
      }
    }, 50);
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

  async function startReadingInput(targetInput: string) {
    const trimmed = targetInput.trim();
    if (!trimmed) {
      return;
    }

    abortControllerRef.current?.abort();
    clearTimers();

    const controller = new AbortController();
    abortControllerRef.current = controller;

    setMode("input");
    setSubmittedInput(trimmed);
    setSelectedImageFiles([]);
    setErrorMessage("");
    setSuggestPhotoOnError(false);
    setSaveError("");
    setResult(null);
    setSelectedIndexes(new Set());
    setSelectedFolderId(defaultFolderId);
    setStep("reading");
    startProgressBar();

    try {
      const accessToken = await getSupabaseAccessToken();
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      if (accessToken) {
        headers.Authorization = `Bearer ${accessToken}`;
      }

      const response = await fetch("/api/import", {
        method: "POST",
        headers,
        body: JSON.stringify({ input: trimmed }),
        signal: controller.signal,
      });

      const data = (await response.json()) as
        | ImportApiResponse
        | { error?: string; suggestPhoto?: boolean };

      if (controller.signal.aborted) {
        return;
      }

      clearTimers();

      if (!response.ok || "error" in data || !("recipes" in data)) {
        const message =
          "error" in data && typeof data.error === "string" && data.error.trim()
            ? data.error
            : "레시피를 읽는 중 문제가 생겼어요";
        setErrorMessage(message);
        setSuggestPhotoOnError(
          "suggestPhoto" in data && Boolean(data.suggestPhoto),
        );
        setStep("error");
        return;
      }

      if (!Array.isArray(data.recipes) || data.recipes.length === 0) {
        setErrorMessage("이 영상에서 레시피를 찾지 못했어요");
        setStep("error");
        return;
      }

      const initialSelected = new Set<number>();
      data.recipes.forEach((recipe, index) => {
        if (!data.source_url) {
          initialSelected.add(index);
          return;
        }
        const key = `${data.source_url}::${recipe.name.trim()}`;
        if (!existingSourceUrlKeys.has(key)) {
          initialSelected.add(index);
        }
      });

      setProgress(100);
      setResult({ mode: "input", data });
      setSelectedIndexes(initialSelected);
      finishTimerRef.current = window.setTimeout(() => {
        setStep("select");
      }, 280);
    } catch (error) {
      if (controller.signal.aborted) {
        return;
      }
      clearTimers();
      console.error("Failed to import recipe:", error);
      setErrorMessage("레시피를 읽는 중 문제가 생겼어요");
      setStep("error");
    }
  }

  useEffect(() => {
    startReadingInputRef.current = startReadingInput;
  });

  useEffect(() => {
    if (!isOpen) {
      hasAutoStartedRef.current = false;
      return;
    }

    const trimmedInitial = initialInput?.trim();
    if (!trimmedInitial || hasAutoStartedRef.current) {
      return;
    }

    hasAutoStartedRef.current = true;
    const timerId = window.setTimeout(() => {
      void startReadingInputRef.current(trimmedInitial);
    }, 0);

    return () => {
      window.clearTimeout(timerId);
    };
  }, [isOpen, initialInput]);

  async function startReadingImages(files: File[]) {
    const picked = files.slice(0, MAX_IMPORT_IMAGES);
    if (picked.length === 0) {
      return;
    }

    abortControllerRef.current?.abort();
    clearTimers();

    const controller = new AbortController();
    abortControllerRef.current = controller;

    setMode("image");
    setSelectedImageFiles(picked);
    setSubmittedInput("");
    setErrorMessage("");
    setSuggestPhotoOnError(false);
    setSaveError("");
    setResult(null);
    setSelectedIndexes(new Set());
    setSelectedFolderId(defaultFolderId);
    setStep("reading");
    startProgressBar();

    try {
      const formData = new FormData();
      const resizedBlobs = await Promise.all(
        picked.map((file) => resizeImageToMaxSide(file, 1600)),
      );

      if (controller.signal.aborted) {
        return;
      }

      resizedBlobs.forEach((blob, index) => {
        formData.append("images", blob, `image-${index + 1}.jpg`);
      });

      const accessToken = await getSupabaseAccessToken();
      const headers: Record<string, string> = {};
      if (accessToken) {
        headers.Authorization = `Bearer ${accessToken}`;
      }

      const response = await fetch("/api/read-images", {
        method: "POST",
        headers,
        body: formData,
        signal: controller.signal,
      });

      const data = (await response.json()) as
        | ReadImageRecipesResponse
        | { error?: string };

      if (controller.signal.aborted) {
        return;
      }

      clearTimers();

      if (!response.ok || "error" in data || !("recipes" in data)) {
        const message =
          "error" in data && typeof data.error === "string" && data.error.trim()
            ? data.error
            : "사진을 분석하는 중 문제가 생겼어요";
        setErrorMessage(message);
        setStep("error");
        return;
      }

      if (!Array.isArray(data.recipes) || data.recipes.length === 0) {
        setErrorMessage("이 사진에서 레시피를 찾지 못했어요");
        setStep("error");
        return;
      }

      const initialSelected = new Set<number>(
        data.recipes.map((_, index) => index),
      );

      setProgress(100);
      setResult({ mode: "image", data });
      setSelectedIndexes(initialSelected);
      finishTimerRef.current = window.setTimeout(() => {
        setStep("select");
      }, 280);
    } catch (error) {
      if (controller.signal.aborted) {
        return;
      }
      clearTimers();
      console.error("Failed to read recipes from images:", error);
      setErrorMessage("사진을 분석하는 중 문제가 생겼어요");
      setStep("error");
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void startReadingInput(inputText);
  }

  function handleImageInputChange(event: ChangeEvent<HTMLInputElement>) {
    const fileList = event.target.files;
    const files = fileList ? Array.from(fileList) : [];
    event.target.value = "";
    if (files.length === 0) {
      return;
    }
    void startReadingImages(files);
  }

  function handleRetry() {
    if (mode === "image") {
      void startReadingImages(selectedImageFiles);
    } else {
      void startReadingInput(submittedInput);
    }
  }

  function handleToggleAll() {
    if (selectableIndexes.length === 0) {
      return;
    }

    if (allSelectableChecked) {
      setSelectedIndexes(new Set());
    } else {
      setSelectedIndexes(new Set(selectableIndexes));
    }
  }

  function handleToggleRecipe(index: number) {
    if (duplicateIndexes.has(index)) {
      return;
    }

    setSelectedIndexes((prev) => {
      const next = new Set(prev);
      if (next.has(index)) {
        next.delete(index);
      } else {
        next.add(index);
      }
      return next;
    });
  }

  async function handleSave() {
    if (!result || selectedCount === 0 || isSaving) {
      return;
    }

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
          courseFrom: courseFromRecipeId ?? null,
          recipes: recipesToSave,
        });
        onSaved(saved);
        resetAndClose();
        return;
      }

      const recipesToSave = result.data.recipes.filter((_, index) =>
        selectedIndexes.has(index),
      );
      if (recipesToSave.length === 0) {
        setIsSaving(false);
        return;
      }

      const firstPhoto = selectedImageFiles[0];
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
      onSaved(saved);
      resetAndClose();
    } catch (error) {
      console.error("Failed to save recipes:", error);
      if (uploadedPhotoUrl) {
        void deleteRecipePhotoByUrl(uploadedPhotoUrl);
      }
      setSaveError("레시피를 저장하지 못했어요");
      setIsSaving(false);
    }
  }

  if (!isOpen) {
    return null;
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

      {step === "sheet" && !initialInput?.trim() && (
        <div
          className="fixed inset-0 z-40 flex items-end justify-center bg-black/35"
          onClick={resetAndClose}
        >
          <div
            className="w-full max-w-[430px] rounded-t-2xl bg-background px-5 pt-6 pb-[max(2rem,env(safe-area-inset-bottom))] shadow-[0_-8px_28px_rgba(31,26,23,0.12)]"
            onClick={(event) => event.stopPropagation()}
          >
            <h2 className="text-lg font-bold tracking-tight text-foreground">
              레시피 가져오기
            </h2>

            <form onSubmit={handleSubmit} className="mt-4 flex flex-col gap-3.5">
              <div className="flex items-start gap-2 rounded-xl border border-line bg-background px-3.5 py-2.5 focus-within:border-tomato">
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
                  className="mt-0.5 shrink-0 text-sm font-semibold text-tomato"
                >
                  붙여넣기
                </button>
              </div>

              <button
                type="submit"
                disabled={!inputText.trim()}
                className="w-full rounded-xl bg-tomato py-3.5 text-[15px] font-semibold text-white transition-opacity disabled:opacity-40"
              >
                레시피 읽기
              </button>
            </form>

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
                  const targetUrl = defaultFolderId
                    ? `/recipe/new?folderId=${encodeURIComponent(defaultFolderId)}`
                    : "/recipe/new";
                  resetAndClose();
                  router.push(targetUrl);
                }}
                className="w-full rounded-xl border border-line bg-background py-3 text-sm font-medium text-foreground"
              >
                직접 입력
              </button>
            </div>
          </div>
        </div>
      )}

      {step === "reading" && (
        <div className="fixed inset-0 z-40 flex justify-center bg-background">
          <div className="flex h-full w-full max-w-[430px] flex-col bg-background">
            <header className="flex items-center px-4 py-4">
              <button
                type="button"
                onClick={resetAndClose}
                aria-label="취소"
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
              <h2 className="text-lg font-bold tracking-tight text-foreground">
                레시피를 읽고 있어요
              </h2>

              <div className="mt-6 h-2 w-full overflow-hidden rounded-full bg-placeholder">
                <div
                  className="h-full rounded-full bg-tomato transition-[width] duration-150 ease-out"
                  style={{ width: `${Math.round(progress)}%` }}
                />
              </div>

              <p className="mt-4 w-full truncate text-xs text-muted">
                {mode === "image"
                  ? `사진 ${selectedImageFiles.length}장`
                  : looksLikeUrl(submittedInput)
                    ? submittedInput
                    : "붙여넣은 글"}
              </p>
            </main>
          </div>
        </div>
      )}

      {step === "error" && (
        <div className="fixed inset-0 z-40 flex justify-center bg-background">
          <div className="flex h-full w-full max-w-[430px] flex-col bg-background">
            <header className="flex items-center px-4 py-4">
              <button
                type="button"
                onClick={resetAndClose}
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
                {errorMessage}
              </p>

              <div className="mt-6 flex w-full flex-col gap-2.5">
                {suggestPhotoOnError && (
                  <button
                    type="button"
                    onClick={() => imageInputRef.current?.click()}
                    className="w-full rounded-xl bg-tomato py-3.5 text-[15px] font-semibold text-white"
                  >
                    사진으로 추가
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleRetry}
                  className={`w-full rounded-xl py-3.5 text-[15px] font-semibold ${
                    suggestPhotoOnError
                      ? "border border-line bg-background text-foreground"
                      : "bg-tomato text-white"
                  }`}
                >
                  다시 시도
                </button>
                <button
                  type="button"
                  onClick={resetAndClose}
                  className="w-full rounded-xl border border-line bg-background py-3.5 text-[15px] font-medium text-foreground"
                >
                  닫기
                </button>
              </div>
            </main>
          </div>
        </div>
      )}

      {step === "select" && (
        <div className="fixed inset-0 z-40 flex justify-center bg-background">
          <div className="flex h-full w-full max-w-[430px] flex-col bg-background">
            <header className="flex items-center px-4 pt-4 pb-2">
              <button
                type="button"
                onClick={resetAndClose}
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
                        ? "border-tomato bg-tomato text-white"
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
                                ? "border-tomato bg-tomato text-white"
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
              <div className="mb-4">
                <FolderPicker
                  folders={folders}
                  value={selectedFolderId}
                  onChange={setSelectedFolderId}
                  onFolderCreated={onFolderCreated}
                  disabled={isSaving}
                />
              </div>
              {saveError && (
                <p className="mb-2.5 text-center text-xs text-tomato">
                  {saveError}
                </p>
              )}
              <button
                type="button"
                onClick={() => void handleSave()}
                disabled={selectedCount === 0 || isSaving}
                className="w-full rounded-xl bg-tomato py-3.5 text-[15px] font-semibold text-white transition-opacity disabled:opacity-40"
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
