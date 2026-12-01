"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useAuth } from "@/components/AnonymousAuthProvider";
import {
  copyExternalPhotoToStorage,
  deleteRecipePhotoByUrl,
  resizeImageToMaxSide,
} from "@/lib/photo";
import {
  saveImportedRecipes,
  updateRecipeCourseSuggestions,
} from "@/lib/recipes";
import { getSupabaseAccessToken } from "@/lib/supabase";
import { track } from "@/lib/track";
import type {
  CourseApiResponse,
  CourseMenuSuggestion,
  Folder,
  ImportApiResponse,
  ImportedRecipeItem,
  ReadImageRecipesResponse,
  Recipe,
  RecipeIngredient,
} from "@/types/recipe";

const PROGRESS_DURATION_MS = 10_000;
const MAX_WAITING_PROGRESS = 90;
const MAX_IMPORT_IMAGES = 5;

export type BackgroundImportMode = "input" | "image";
export type BackgroundImportStatus = "reading" | "done" | "error";

export type BackgroundImportResult =
  | {
      mode: "input";
      data: ImportApiResponse;
    }
  | {
      mode: "image";
      data: ReadImageRecipesResponse;
    };

/** 앱이 대신 골라 준 영상을 읽는 동안 보여 줄 제목과 썸네일 */
export interface ImportPreview {
  title: string;
  thumbnailUrl: string;
  /** 메뉴 이름으로 찾은 영상이면 그 메뉴 이름. 영상에 레시피가 여러 개일 때 이것과 가장 맞는 하나만 담는다. */
  menuName?: string;
}

export interface BackgroundImportJob {
  id: number;
  startedAt: number;
  mode: BackgroundImportMode;
  submittedInput: string;
  preview: ImportPreview | null;
  selectedImageFiles: File[];
  defaultFolderId: string | null;
  status: BackgroundImportStatus;
  progress: number;
  result: BackgroundImportResult | null;
  errorMessage: string;
  suggestPhotoOnError: boolean;
}

export interface CourseMenuJob {
  recipeId: string;
  startedAt: number;
  status: "loading" | "done" | "error";
  progress: number;
  menus: CourseMenuSuggestion[] | null;
  errorMessage: string;
}

export interface CourseCardJob {
  key: string;
  recipeId: string;
  videoUrl: string;
  menuName: string;
  startedAt: number;
  status: "reading" | "saved" | "error";
  savedRecipeId: string | null;
  errorMessage: string;
}

interface StartCourseMenuJobParams {
  recipeId: string;
  name: string;
  ingredients: RecipeIngredient[];
}

interface StartCourseCardJobParams {
  recipeId: string;
  folderId: string | null;
  menuName: string;
  videoUrl: string;
  videoId?: string | null;
}

interface ImportJobsContextValue {
  importJob: BackgroundImportJob | null;
  isImportModalOpen: boolean;
  importDefaultFolderId: string | null;
  courseMenuJobs: Record<string, CourseMenuJob>;
  courseCardJobs: Record<string, CourseCardJob>;
  recipesRevision: number;
  foldersRevision: number;
  lastSavedRecipes: Recipe[];
  lastCreatedFolder: Folder | null;
  openImportSheet: (options?: { defaultFolderId?: string | null }) => void;
  openActiveImportModal: () => void;
  closeImportModal: () => void;
  clearImportJob: () => void;
  startImportInputJob: (
    rawInput: string,
    defaultFolderId?: string | null,
    preview?: ImportPreview | null,
  ) => void;
  startImportImagesJob: (
    files: File[],
    defaultFolderId?: string | null,
  ) => void;
  startCourseMenuJob: (params: StartCourseMenuJobParams) => void;
  startCourseCardJob: (params: StartCourseCardJobParams) => void;
  notifyRecipesSaved: (saved: Recipe[]) => void;
  notifyFolderCreated: (folder: Folder) => void;
}

const ImportJobsContext = createContext<ImportJobsContextValue | null>(null);

export function getCourseCardJobKey(recipeId: string, videoUrl: string): string {
  return `${recipeId}::${videoUrl}`;
}

function normalizeForSimilarity(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^0-9a-z가-힣]/g, "")
    .trim();
}

function getBigrams(value: string): string[] {
  if (value.length < 2) {
    return value ? [value] : [];
  }
  const bigrams: string[] = [];
  for (let i = 0; i < value.length - 1; i += 1) {
    bigrams.push(value.slice(i, i + 2));
  }
  return bigrams;
}

function computeMenuNameSimilarity(a: string, b: string): number {
  const normA = normalizeForSimilarity(a);
  const normB = normalizeForSimilarity(b);
  if (!normA || !normB) {
    return 0;
  }
  if (normA === normB) {
    return 1;
  }

  const shorter = normA.length <= normB.length ? normA : normB;
  const longer = normA.length > normB.length ? normA : normB;
  if (longer.includes(shorter)) {
    return 0.8 + (shorter.length / longer.length) * 0.19;
  }

  const bigramsA = getBigrams(normA);
  const bigramsB = getBigrams(normB);
  const countsB = new Map<string, number>();
  for (const bg of bigramsB) {
    countsB.set(bg, (countsB.get(bg) ?? 0) + 1);
  }

  let bigramMatches = 0;
  for (const bg of bigramsA) {
    const remaining = countsB.get(bg) ?? 0;
    if (remaining > 0) {
      bigramMatches += 1;
      countsB.set(bg, remaining - 1);
    }
  }
  const dice =
    bigramsA.length + bigramsB.length > 0
      ? (2 * bigramMatches) / (bigramsA.length + bigramsB.length)
      : 0;

  const charsB = new Set(normB.split(""));
  let charOverlap = 0;
  for (const ch of new Set(normA.split(""))) {
    if (charsB.has(ch)) {
      charOverlap += 1;
    }
  }
  const charScore = charOverlap / Math.max(normA.length, normB.length);

  return dice * 0.75 + charScore * 0.25;
}

export function pickBestMatchingRecipe(
  recipes: ImportedRecipeItem[],
  menuName: string,
): ImportedRecipeItem {
  if (recipes.length <= 1) {
    return recipes[0];
  }

  let best = recipes[0];
  let bestScore = computeMenuNameSimilarity(recipes[0].name, menuName);

  for (let index = 1; index < recipes.length; index += 1) {
    const candidate = recipes[index];
    const score = computeMenuNameSimilarity(candidate.name, menuName);
    if (score > bestScore) {
      best = candidate;
      bestScore = score;
    }
  }

  return best;
}

interface StatusPillEntry {
  kind: "import" | "course-menu" | "course-card";
  startedAt: number;
  title: string;
  showWarning: boolean;
  clickable: boolean;
}

export function ImportJobsProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [importJob, setImportJob] = useState<BackgroundImportJob | null>(null);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [importDefaultFolderId, setImportDefaultFolderId] = useState<
    string | null
  >(null);
  const [courseMenuJobs, setCourseMenuJobs] = useState<
    Record<string, CourseMenuJob>
  >({});
  const [courseCardJobs, setCourseCardJobs] = useState<
    Record<string, CourseCardJob>
  >({});
  const [recipesRevision, setRecipesRevision] = useState(0);
  const [foldersRevision, setFoldersRevision] = useState(0);
  const [lastSavedRecipes, setLastSavedRecipes] = useState<Recipe[]>([]);
  const [lastCreatedFolder, setLastCreatedFolder] = useState<Folder | null>(
    null,
  );

  const importJobIdRef = useRef(0);
  const importAbortRef = useRef<AbortController | null>(null);
  const importProgressTimerRef = useRef<number | null>(null);
  const courseMenuTimersRef = useRef<Map<string, number>>(new Map());
  const courseMenuJobsRef = useRef(courseMenuJobs);
  const courseCardJobsRef = useRef(courseCardJobs);

  useEffect(() => {
    courseMenuJobsRef.current = courseMenuJobs;
  }, [courseMenuJobs]);

  useEffect(() => {
    courseCardJobsRef.current = courseCardJobs;
  }, [courseCardJobs]);

  // 끝난 작업(성공, 실패)을 한 번씩 events에 남긴다.
  const trackedJobsRef = useRef<Set<string>>(new Set());
  const trackOnce = useCallback(
    (key: string, name: string, props: Record<string, string | number | boolean | null>) => {
      if (trackedJobsRef.current.has(key)) {
        return;
      }
      trackedJobsRef.current.add(key);
      track(name, props);
    },
    [],
  );

  useEffect(() => {
    if (!importJob || (importJob.status !== "done" && importJob.status !== "error")) {
      return;
    }
    const seconds = Math.round((Date.now() - importJob.startedAt) / 1000);
    const input = importJob.mode === "input" ? importJob.submittedInput : "images";
    if (importJob.status === "done") {
      const data = importJob.result?.data as { recipes?: unknown[]; cached?: unknown } | undefined;
      trackOnce(`import:${importJob.id}:${importJob.startedAt}`, "read_done", {
        input,
        recipes: Array.isArray(data?.recipes) ? data.recipes.length : null,
        seconds,
        cached: typeof data?.cached === "boolean" ? data.cached : null,
      });
    } else {
      trackOnce(`import:${importJob.id}:${importJob.startedAt}`, "read_error", {
        input,
        error: importJob.errorMessage,
        seconds,
      });
    }
  }, [importJob, trackOnce]);

  useEffect(() => {
    for (const job of Object.values(courseMenuJobs)) {
      if (job.status === "loading") {
        continue;
      }
      const seconds = Math.round((Date.now() - job.startedAt) / 1000);
      trackOnce(
        `menus:${job.recipeId}:${job.startedAt}`,
        job.status === "done" ? "next_menus_done" : "next_menus_error",
        job.status === "done"
          ? { recipe_id: job.recipeId, count: job.menus?.length ?? 0, seconds }
          : { recipe_id: job.recipeId, error: job.errorMessage, seconds },
      );
    }
  }, [courseMenuJobs, trackOnce]);

  useEffect(() => {
    for (const job of Object.values(courseCardJobs)) {
      if (job.status === "reading") {
        continue;
      }
      const seconds = Math.round((Date.now() - job.startedAt) / 1000);
      trackOnce(
        `card:${job.key}:${job.startedAt}`,
        job.status === "saved" ? "next_meal_saved" : "next_meal_error",
        job.status === "saved"
          ? { menu: job.menuName, recipe_id: job.savedRecipeId, seconds }
          : { menu: job.menuName, error: job.errorMessage, seconds },
      );
    }
  }, [courseCardJobs, trackOnce]);

  const clearImportProgressTimer = useCallback(() => {
    if (importProgressTimerRef.current !== null) {
      window.clearInterval(importProgressTimerRef.current);
      importProgressTimerRef.current = null;
    }
  }, []);

  const clearCourseMenuTimer = useCallback((recipeId: string) => {
    const existing = courseMenuTimersRef.current.get(recipeId);
    if (existing !== undefined) {
      window.clearInterval(existing);
      courseMenuTimersRef.current.delete(recipeId);
    }
  }, []);

  useEffect(() => {
    const timersMap = courseMenuTimersRef.current;
    return () => {
      importAbortRef.current?.abort();
      clearImportProgressTimer();
      for (const timerId of timersMap.values()) {
        window.clearInterval(timerId);
      }
      timersMap.clear();
    };
  }, [clearImportProgressTimer]);

  const hasRunningJob = useMemo(() => {
    if (importJob?.status === "reading") {
      return true;
    }
    if (
      Object.values(courseMenuJobs).some((job) => job.status === "loading")
    ) {
      return true;
    }
    if (
      Object.values(courseCardJobs).some((job) => job.status === "reading")
    ) {
      return true;
    }
    return false;
  }, [importJob, courseMenuJobs, courseCardJobs]);

  useEffect(() => {
    if (!hasRunningJob) {
      return;
    }

    function handleBeforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = "";
    }

    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
    };
  }, [hasRunningJob]);

  const notifyRecipesSaved = useCallback((saved: Recipe[]) => {
    if (saved.length === 0) {
      return;
    }
    setLastSavedRecipes(saved);
    setRecipesRevision((prev) => prev + 1);
  }, []);

  const notifyFolderCreated = useCallback((folder: Folder) => {
    setLastCreatedFolder(folder);
    setFoldersRevision((prev) => prev + 1);
  }, []);

  const openImportSheet = useCallback(
    (options?: { defaultFolderId?: string | null }) => {
      const nextDefaultFolderId = options?.defaultFolderId ?? null;
      setImportDefaultFolderId(nextDefaultFolderId);
      setIsImportModalOpen(true);
    },
    [],
  );

  const openActiveImportModal = useCallback(() => {
    setIsImportModalOpen(true);
  }, []);

  const closeImportModal = useCallback(() => {
    setIsImportModalOpen(false);
  }, []);

  const clearImportJob = useCallback(() => {
    importAbortRef.current?.abort();
    importAbortRef.current = null;
    clearImportProgressTimer();
    setImportJob(null);
  }, [clearImportProgressTimer]);

  const startImportProgress = useCallback(
    (jobId: number) => {
      clearImportProgressTimer();
      const startedAt = Date.now();
      importProgressTimerRef.current = window.setInterval(() => {
        const elapsed = Date.now() - startedAt;
        const ratio = Math.min(elapsed / PROGRESS_DURATION_MS, 1);
        const nextProgress = ratio * MAX_WAITING_PROGRESS;
        setImportJob((prev) => {
          if (!prev || prev.id !== jobId || prev.status !== "reading") {
            return prev;
          }
          return { ...prev, progress: nextProgress };
        });
        if (ratio >= 1) {
          clearImportProgressTimer();
        }
      }, 50);
    },
    [clearImportProgressTimer],
  );

  const startImportInputJob = useCallback(
    (
      rawInput: string,
      defaultFolderId?: string | null,
      preview?: ImportPreview | null,
    ) => {
      const trimmed = rawInput.trim();
      if (!trimmed) {
        return;
      }

      importAbortRef.current?.abort();
      clearImportProgressTimer();

      const controller = new AbortController();
      importAbortRef.current = controller;

      const jobId = importJobIdRef.current + 1;
      importJobIdRef.current = jobId;
      const folderId =
        defaultFolderId !== undefined ? defaultFolderId : importDefaultFolderId;

      setImportJob({
        id: jobId,
        startedAt: Date.now(),
        mode: "input",
        submittedInput: trimmed,
        preview: preview ?? null,
        selectedImageFiles: [],
        defaultFolderId: folderId ?? null,
        status: "reading",
        progress: 0,
        result: null,
        errorMessage: "",
        suggestPhotoOnError: false,
      });
      startImportProgress(jobId);

      void (async () => {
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

          const data = (await response.json().catch(() => ({}))) as
            | ImportApiResponse
            | { error?: string; suggestPhoto?: boolean };

          if (controller.signal.aborted || importJobIdRef.current !== jobId) {
            return;
          }

          clearImportProgressTimer();

          if (!response.ok || "error" in data || !("recipes" in data)) {
            const message =
              "error" in data &&
              typeof data.error === "string" &&
              data.error.trim()
                ? data.error
                : "레시피를 읽는 중 문제가 생겼어요";
            setImportJob((prev) =>
              prev && prev.id === jobId
                ? {
                    ...prev,
                    status: "error",
                    errorMessage: message,
                    suggestPhotoOnError:
                      "suggestPhoto" in data && Boolean(data.suggestPhoto),
                  }
                : prev,
            );
            return;
          }

          if (!Array.isArray(data.recipes) || data.recipes.length === 0) {
            setImportJob((prev) =>
              prev && prev.id === jobId
                ? {
                    ...prev,
                    status: "error",
                    errorMessage: "이 영상에서 레시피를 찾지 못했어요",
                  }
                : prev,
            );
            return;
          }

          setImportJob((prev) =>
            prev && prev.id === jobId
              ? {
                  ...prev,
                  status: "done",
                  progress: 100,
                  result: { mode: "input", data },
                }
              : prev,
          );
        } catch (error) {
          if (controller.signal.aborted || importJobIdRef.current !== jobId) {
            return;
          }
          clearImportProgressTimer();
          console.error("Failed to import recipe:", error);
          setImportJob((prev) =>
            prev && prev.id === jobId
              ? {
                  ...prev,
                  status: "error",
                  errorMessage: "레시피를 읽는 중 문제가 생겼어요",
                }
              : prev,
          );
        }
      })();
    },
    [clearImportProgressTimer, importDefaultFolderId, startImportProgress],
  );

  const startImportImagesJob = useCallback(
    (files: File[], defaultFolderId?: string | null) => {
      const picked = files.slice(0, MAX_IMPORT_IMAGES);
      if (picked.length === 0) {
        return;
      }

      importAbortRef.current?.abort();
      clearImportProgressTimer();

      const controller = new AbortController();
      importAbortRef.current = controller;

      const jobId = importJobIdRef.current + 1;
      importJobIdRef.current = jobId;
      const folderId =
        defaultFolderId !== undefined ? defaultFolderId : importDefaultFolderId;

      setImportJob({
        id: jobId,
        startedAt: Date.now(),
        mode: "image",
        submittedInput: "",
        preview: null,
        selectedImageFiles: picked,
        defaultFolderId: folderId ?? null,
        status: "reading",
        progress: 0,
        result: null,
        errorMessage: "",
        suggestPhotoOnError: false,
      });
      startImportProgress(jobId);

      void (async () => {
        try {
          const formData = new FormData();
          const resizedBlobs = await Promise.all(
            picked.map((file) => resizeImageToMaxSide(file, 1600)),
          );

          if (controller.signal.aborted || importJobIdRef.current !== jobId) {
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

          const data = (await response.json().catch(() => ({}))) as
            | ReadImageRecipesResponse
            | { error?: string };

          if (controller.signal.aborted || importJobIdRef.current !== jobId) {
            return;
          }

          clearImportProgressTimer();

          if (!response.ok || "error" in data || !("recipes" in data)) {
            const message =
              "error" in data &&
              typeof data.error === "string" &&
              data.error.trim()
                ? data.error
                : "사진을 분석하는 중 문제가 생겼어요";
            setImportJob((prev) =>
              prev && prev.id === jobId
                ? {
                    ...prev,
                    status: "error",
                    errorMessage: message,
                  }
                : prev,
            );
            return;
          }

          if (!Array.isArray(data.recipes) || data.recipes.length === 0) {
            setImportJob((prev) =>
              prev && prev.id === jobId
                ? {
                    ...prev,
                    status: "error",
                    errorMessage: "이 사진에서 레시피를 찾지 못했어요",
                  }
                : prev,
            );
            return;
          }

          setImportJob((prev) =>
            prev && prev.id === jobId
              ? {
                  ...prev,
                  status: "done",
                  progress: 100,
                  result: { mode: "image", data },
                }
              : prev,
          );
        } catch (error) {
          if (controller.signal.aborted || importJobIdRef.current !== jobId) {
            return;
          }
          clearImportProgressTimer();
          console.error("Failed to read recipes from images:", error);
          setImportJob((prev) =>
            prev && prev.id === jobId
              ? {
                  ...prev,
                  status: "error",
                  errorMessage: "사진을 분석하는 중 문제가 생겼어요",
                }
              : prev,
          );
        }
      })();
    },
    [clearImportProgressTimer, importDefaultFolderId, startImportProgress],
  );

  const startCourseMenuJob = useCallback(
    ({ recipeId, name, ingredients }: StartCourseMenuJobParams) => {
      if (!recipeId || !user) {
        return;
      }

      const existing = courseMenuJobsRef.current[recipeId];
      if (existing?.status === "loading") {
        return;
      }

      clearCourseMenuTimer(recipeId);
      const startedAt = Date.now();
      const currentUserId = user.id;

      setCourseMenuJobs((prev) => ({
        ...prev,
        [recipeId]: {
          recipeId,
          startedAt,
          status: "loading",
          progress: 0,
          menus: null,
          errorMessage: "",
        },
      }));

      const timerId = window.setInterval(() => {
        const elapsed = Date.now() - startedAt;
        const ratio = Math.min(elapsed / PROGRESS_DURATION_MS, 1);
        const nextProgress = ratio * MAX_WAITING_PROGRESS;
        setCourseMenuJobs((prev) => {
          const current = prev[recipeId];
          if (!current || current.status !== "loading") {
            return prev;
          }
          return {
            ...prev,
            [recipeId]: {
              ...current,
              progress: nextProgress,
            },
          };
        });
        if (ratio >= 1) {
          clearCourseMenuTimer(recipeId);
        }
      }, 50);
      courseMenuTimersRef.current.set(recipeId, timerId);

      void (async () => {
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
              recipeId,
              name,
              ingredients,
            }),
          });

          const data = (await response.json().catch(() => ({}))) as
            | CourseApiResponse
            | { error?: string };

          clearCourseMenuTimer(recipeId);

          if (!response.ok || "error" in data || !("menus" in data)) {
            const message =
              "error" in data &&
              typeof data.error === "string" &&
              data.error.trim()
                ? data.error
                : "다음 끼니 메뉴를 찾지 못했어요";
            setCourseMenuJobs((prev) => ({
              ...prev,
              [recipeId]: {
                recipeId,
                startedAt,
                status: "error",
                progress: 0,
                menus: null,
                errorMessage: message,
              },
            }));
            return;
          }

          const menus = Array.isArray(data.menus) ? data.menus.slice(0, 3) : [];
          if (menus.length === 0) {
            setCourseMenuJobs((prev) => ({
              ...prev,
              [recipeId]: {
                recipeId,
                startedAt,
                status: "error",
                progress: 0,
                menus: null,
                errorMessage: "다음 끼니 메뉴를 찾지 못했어요",
              },
            }));
            return;
          }

          const generatedAt = new Date().toISOString();
          try {
            await updateRecipeCourseSuggestions({
              recipeId,
              userId: currentUserId,
              suggestions: menus,
              generatedAt,
            });
          } catch (saveError) {
            console.error("Failed to save course suggestions:", saveError);
          }

          setCourseMenuJobs((prev) => ({
            ...prev,
            [recipeId]: {
              recipeId,
              startedAt,
              status: "done",
              progress: 100,
              menus,
              errorMessage: "",
            },
          }));
        } catch (error) {
          clearCourseMenuTimer(recipeId);
          console.error("Failed to fetch course suggestions:", error);
          setCourseMenuJobs((prev) => ({
            ...prev,
            [recipeId]: {
              recipeId,
              startedAt,
              status: "error",
              progress: 0,
              menus: null,
              errorMessage: "다음 끼니 메뉴를 찾지 못했어요",
            },
          }));
        }
      })();
    },
    [clearCourseMenuTimer, user],
  );

  const startCourseCardJob = useCallback(
    ({ recipeId, folderId, menuName, videoUrl }: StartCourseCardJobParams) => {
      const trimmedUrl = videoUrl.trim();
      if (!recipeId || !trimmedUrl || !user) {
        return;
      }

      const key = getCourseCardJobKey(recipeId, trimmedUrl);
      const existing = courseCardJobsRef.current[key];
      if (existing?.status === "reading" || existing?.status === "saved") {
        return;
      }

      const startedAt = Date.now();
      const currentUserId = user.id;

      setCourseCardJobs((prev) => ({
        ...prev,
        [key]: {
          key,
          recipeId,
          videoUrl: trimmedUrl,
          menuName,
          startedAt,
          status: "reading",
          savedRecipeId: null,
          errorMessage: "",
        },
      }));

      void (async () => {
        let uploadedPhotoUrl: string | null = null;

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
            body: JSON.stringify({ input: trimmedUrl }),
          });

          const data = (await response.json().catch(() => ({}))) as
            | ImportApiResponse
            | { error?: string };

          if (!response.ok || "error" in data || !("recipes" in data)) {
            const message =
              "error" in data &&
              typeof data.error === "string" &&
              data.error.trim()
                ? data.error
                : "레시피를 읽는 중 문제가 생겼어요";
            setCourseCardJobs((prev) => ({
              ...prev,
              [key]: {
                key,
                recipeId,
                videoUrl: trimmedUrl,
                menuName,
                startedAt,
                status: "error",
                savedRecipeId: null,
                errorMessage: message,
              },
            }));
            return;
          }

          if (!Array.isArray(data.recipes) || data.recipes.length === 0) {
            setCourseCardJobs((prev) => ({
              ...prev,
              [key]: {
                key,
                recipeId,
                videoUrl: trimmedUrl,
                menuName,
                startedAt,
                status: "error",
                savedRecipeId: null,
                errorMessage: "이 영상에서 레시피를 찾지 못했어요",
              },
            }));
            return;
          }

          const pickedRecipe = pickBestMatchingRecipe(data.recipes, menuName);

          if (data.thumbnail_url) {
            uploadedPhotoUrl = await copyExternalPhotoToStorage(
              data.thumbnail_url,
            );
          }

          const saved = await saveImportedRecipes({
            userId: currentUserId,
            source: data.source,
            sourceUrl: data.source_url,
            videoUrl: data.video_url ?? null,
            videoId: data.video_id ?? null,
            photoUrl: uploadedPhotoUrl,
            folderId,
            courseFrom: recipeId,
            recipes: [pickedRecipe],
          });

          const savedRecipe = saved[0];
          if (!savedRecipe) {
            throw new Error("No saved recipe returned");
          }

          notifyRecipesSaved(saved);
          setCourseCardJobs((prev) => ({
            ...prev,
            [key]: {
              key,
              recipeId,
              videoUrl: trimmedUrl,
              menuName,
              startedAt,
              status: "saved",
              savedRecipeId: savedRecipe.id,
              errorMessage: "",
            },
          }));
        } catch (error) {
          console.error("Failed to save course card recipe:", error);
          if (uploadedPhotoUrl) {
            void deleteRecipePhotoByUrl(uploadedPhotoUrl);
          }
          setCourseCardJobs((prev) => ({
            ...prev,
            [key]: {
              key,
              recipeId,
              videoUrl: trimmedUrl,
              menuName,
              startedAt,
              status: "error",
              savedRecipeId: null,
              errorMessage: "레시피를 저장하지 못했어요",
            },
          }));
        }
      })();
    },
    [notifyRecipesSaved, user],
  );

  const activePill = useMemo<StatusPillEntry | null>(() => {
    const entries: StatusPillEntry[] = [];

    if (importJob && !isImportModalOpen) {
      if (importJob.status === "reading") {
        entries.push({
          kind: "import",
          startedAt: importJob.startedAt,
          title: "레시피를 읽고 있어요",
          showWarning: true,
          clickable: true,
        });
      } else if (importJob.status === "done") {
        entries.push({
          kind: "import",
          startedAt: importJob.startedAt,
          title: "레시피를 다 읽었어요",
          showWarning: false,
          clickable: true,
        });
      } else if (importJob.status === "error") {
        entries.push({
          kind: "import",
          startedAt: importJob.startedAt,
          title: "레시피를 읽지 못했어요",
          showWarning: false,
          clickable: true,
        });
      }
    }

    for (const job of Object.values(courseMenuJobs)) {
      if (job.status === "loading") {
        entries.push({
          kind: "course-menu",
          startedAt: job.startedAt,
          title: "다음 끼니 메뉴를 찾고 있어요",
          showWarning: true,
          clickable: false,
        });
      }
    }

    for (const job of Object.values(courseCardJobs)) {
      if (job.status === "reading") {
        entries.push({
          kind: "course-card",
          startedAt: job.startedAt,
          title: "레시피를 저장하고 있어요",
          showWarning: true,
          clickable: false,
        });
      }
    }

    if (entries.length === 0) {
      return null;
    }

    entries.sort((a, b) => b.startedAt - a.startedAt);
    return entries[0];
  }, [importJob, isImportModalOpen, courseMenuJobs, courseCardJobs]);

  const contextValue = useMemo<ImportJobsContextValue>(
    () => ({
      importJob,
      isImportModalOpen,
      importDefaultFolderId,
      courseMenuJobs,
      courseCardJobs,
      recipesRevision,
      foldersRevision,
      lastSavedRecipes,
      lastCreatedFolder,
      openImportSheet,
      openActiveImportModal,
      closeImportModal,
      clearImportJob,
      startImportInputJob,
      startImportImagesJob,
      startCourseMenuJob,
      startCourseCardJob,
      notifyRecipesSaved,
      notifyFolderCreated,
    }),
    [
      importJob,
      isImportModalOpen,
      importDefaultFolderId,
      courseMenuJobs,
      courseCardJobs,
      recipesRevision,
      foldersRevision,
      lastSavedRecipes,
      lastCreatedFolder,
      openImportSheet,
      openActiveImportModal,
      closeImportModal,
      clearImportJob,
      startImportInputJob,
      startImportImagesJob,
      startCourseMenuJob,
      startCourseCardJob,
      notifyRecipesSaved,
      notifyFolderCreated,
    ],
  );

  return (
    <ImportJobsContext.Provider value={contextValue}>
      {children}
      {activePill && (
        <div
          className="pointer-events-none fixed inset-x-0 bottom-0 z-30 mx-auto w-full max-w-[430px]"
          style={{
            paddingLeft: "20px",
            paddingRight: "92px",
            paddingBottom: "calc(24px + env(safe-area-inset-bottom, 0px))",
          }}
        >
          <div className="flex min-h-[60px] items-center">
            {activePill.clickable ? (
              <button
                type="button"
                onClick={openActiveImportModal}
                className="pointer-events-auto flex max-w-full flex-col items-start rounded-full border border-line bg-background px-4 py-2.5 text-left shadow-[0_6px_18px_rgba(31,26,23,0.12)] transition-transform active:scale-[0.98]"
              >
                <span className="truncate text-xs font-semibold text-foreground">
                  {activePill.title}
                </span>
                {activePill.showWarning && (
                  <span className="mt-0.5 truncate text-[11px] text-muted">
                    다 읽으면 알려 드릴게요
                  </span>
                )}
              </button>
            ) : (
              <div className="pointer-events-auto flex max-w-full flex-col items-start rounded-full border border-line bg-background px-4 py-2.5 text-left shadow-[0_6px_18px_rgba(31,26,23,0.12)]">
                <span className="truncate text-xs font-semibold text-foreground">
                  {activePill.title}
                </span>
                {activePill.showWarning && (
                  <span className="mt-0.5 truncate text-[11px] text-muted">
                    다 읽으면 알려 드릴게요
                  </span>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </ImportJobsContext.Provider>
  );
}

export function useImportJobs() {
  const context = useContext(ImportJobsContext);
  if (!context) {
    throw new Error("useImportJobs must be used within ImportJobsProvider");
  }
  return context;
}
