import { ensureAnonymousSession, getSupabaseClient } from "@/lib/supabase";
import type {
  EatenHow,
  WishKind,
  CourseMenuSuggestion,
  CourseSavedMenu,
  CourseVideo,
  ExtractedImageRecipe,
  ExtractedRecipe,
  ImportedRecipeItem,
  Recipe,
  RecipeIngredient,
  RecipeSource,
} from "@/types/recipe";
import { isCourseMenuLevel } from "@/types/recipe";

function parseIngredients(value: unknown): RecipeIngredient[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .map((item): RecipeIngredient | null => {
      if (!item || typeof item !== "object") {
        return null;
      }

      const raw = item as { name?: unknown; amount?: unknown };
      const name = typeof raw.name === "string" ? raw.name.trim() : "";
      if (!name) {
        return null;
      }

      const amount =
        typeof raw.amount === "string" && raw.amount.trim().length > 0
          ? raw.amount.trim()
          : null;

      return { name, amount };
    })
    .filter((item): item is RecipeIngredient => item !== null);
}

function parseSteps(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .filter((step): step is string => typeof step === "string")
    .map((step) => step.trim())
    .filter((step) => step.length > 0);
}

const VALID_RECIPE_SOURCES = new Set<RecipeSource>([
  "youtube",
  "image",
  "manual",
  "web",
  "instagram",
  "tiktok",
  "text",
]);

function parseSource(value: unknown): RecipeSource {
  if (typeof value === "string" && VALID_RECIPE_SOURCES.has(value as RecipeSource)) {
    return value as RecipeSource;
  }
  return "youtube";
}

function normalizeFolder(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function parseStringList(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}

function parseCourseVideo(value: unknown): CourseVideo | null {
  if (!value || typeof value !== "object") {
    return null;
  }

  const raw = value as Record<string, unknown>;
  const videoId = typeof raw.video_id === "string" ? raw.video_id.trim() : "";
  const title = typeof raw.title === "string" ? raw.title.trim() : "";
  const channelTitle =
    typeof raw.channel_title === "string" ? raw.channel_title.trim() : "";
  const thumbnailUrl =
    typeof raw.thumbnail_url === "string" ? raw.thumbnail_url.trim() : "";
  const url = typeof raw.url === "string" ? raw.url.trim() : "";
  const viewCount =
    typeof raw.view_count === "number" && Number.isFinite(raw.view_count)
      ? raw.view_count
      : 0;

  if (!videoId || !url) {
    return null;
  }

  return {
    video_id: videoId,
    title,
    channel_title: channelTitle,
    thumbnail_url: thumbnailUrl,
    view_count: viewCount,
    url,
  };
}

function parseCourseSuggestions(value: unknown): CourseMenuSuggestion[] | null {
  if (!Array.isArray(value)) {
    return null;
  }

  const parsed = value
    .map((item): CourseMenuSuggestion | null => {
      if (!item || typeof item !== "object") {
        return null;
      }

      const raw = item as Record<string, unknown>;
      const name = typeof raw.name === "string" ? raw.name.trim() : "";
      if (!name) {
        return null;
      }

      return {
        ...(isCourseMenuLevel(raw.level) ? { level: raw.level } : {}),
        name,
        reused_ingredients: parseStringList(raw.reused_ingredients),
        extra_ingredients: parseStringList(raw.extra_ingredients),
        video: parseCourseVideo(raw.video),
      };
    })
    .filter((item): item is CourseMenuSuggestion => item !== null);

  return parsed.length > 0 ? parsed : null;
}

export function normalizeRecipeRow(row: Record<string, unknown>): Recipe {
  const videoUrl = typeof row.video_url === "string" ? row.video_url : null;
  const sourceUrl =
    typeof row.source_url === "string" ? row.source_url : videoUrl;

  return {
    id: String(row.id ?? ""),
    user_id: String(row.user_id ?? ""),
    video_url: videoUrl,
    video_id: typeof row.video_id === "string" ? row.video_id : null,
    source_url: sourceUrl,
    photo_url: typeof row.photo_url === "string" ? row.photo_url : null,
    source: parseSource(row.source),
    folder: normalizeFolder(row.folder),
    folder_id: typeof row.folder_id === "string" ? row.folder_id : null,
    name: typeof row.name === "string" ? row.name : null,
    start_seconds:
      typeof row.start_seconds === "number" && Number.isFinite(row.start_seconds)
        ? row.start_seconds
        : null,
    ingredients: parseIngredients(row.ingredients),
    steps: parseSteps(row.steps),
    course_from: typeof row.course_from === "string" ? row.course_from : null,
    course_suggestions: parseCourseSuggestions(row.course_suggestions),
    course_generated_at:
      typeof row.course_generated_at === "string"
        ? row.course_generated_at
        : null,
    course_saved_at:
      typeof row.course_saved_at === "string" ? row.course_saved_at : null,
    course_saved_menus: parseCourseSavedMenus(row.course_saved_menus),
    kind: row.kind === "place" ? "place" : "food",
    wish_note:
      typeof row.wish_note === "string" && row.wish_note.trim()
        ? row.wish_note.trim()
        : null,
    eaten_at: typeof row.eaten_at === "string" ? row.eaten_at : null,
    eaten_how:
      row.eaten_how === "cook" || row.eaten_how === "order" || row.eaten_how === "go"
        ? row.eaten_how
        : null,
    created_at: typeof row.created_at === "string" ? row.created_at : "",
    updated_at: typeof row.updated_at === "string" ? row.updated_at : null,
  };
}

/**
 * Extracts distinct non-empty folder names ordered by most recently used.
 */
export function extractRecentFolders(recipes: Recipe[]): string[] {
  const sorted = [...recipes].sort((a, b) => {
    const aTime = Date.parse(a.updated_at || a.created_at || "") || 0;
    const bTime = Date.parse(b.updated_at || b.created_at || "") || 0;
    return bTime - aTime;
  });

  const seen = new Set<string>();
  const folders: string[] = [];

  for (const recipe of sorted) {
    const folder = normalizeFolder(recipe.folder);
    if (folder && !seen.has(folder)) {
      seen.add(folder);
      folders.push(folder);
    }
  }

  return folders;
}

export async function fetchUserRecipes(userId: string): Promise<Recipe[]> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    return [];
  }

  const { data, error } = await supabase
    .from("recipes")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });

  if (error) {
    throw error;
  }

  return (data ?? []).map((row) =>
    normalizeRecipeRow(row as Record<string, unknown>),
  );
}

export async function fetchUserFolders(userId: string): Promise<string[]> {
  const recipes = await fetchUserRecipes(userId);
  return extractRecentFolders(recipes);
}

export async function saveUserRecipes(params: {
  userId?: string | null;
  videoUrl: string;
  videoId: string;
  folder?: string | null;
  folderId?: string | null;
  recipes: ExtractedRecipe[];
}): Promise<Recipe[]> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error("Supabase is not configured.");
  }

  let activeUserId = params.userId ?? null;
  if (!activeUserId) {
    const anonymousUser = await ensureAnonymousSession();
    activeUserId = anonymousUser?.id ?? null;
  }

  if (!activeUserId) {
    throw new Error("Anonymous user session is unavailable.");
  }

  const folder = normalizeFolder(params.folder);
  const folderId = params.folderId ?? null;

  const rows = params.recipes.map((recipe) => ({
    user_id: activeUserId,
    video_url: params.videoUrl,
    video_id: params.videoId,
    source_url: params.videoUrl,
    source: "youtube" as const,
    folder,
    folder_id: folderId,
    name: recipe.name,
    start_seconds: recipe.start_seconds,
    ingredients: recipe.ingredients,
    steps: recipe.steps,
  }));

  const { data, error } = await supabase
    .from("recipes")
    .insert(rows)
    .select("*");

  if (error) {
    throw error;
  }

  return (data ?? []).map((row) =>
    normalizeRecipeRow(row as Record<string, unknown>),
  );
}

export async function saveImportedRecipes(params: {
  userId?: string | null;
  source: Exclude<RecipeSource, "manual" | "image">;
  sourceUrl: string | null;
  videoUrl?: string | null;
  videoId?: string | null;
  photoUrl?: string | null;
  folderId?: string | null;
  courseFrom?: string | null;
  recipes: ImportedRecipeItem[];
}): Promise<Recipe[]> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error("Supabase is not configured.");
  }

  let activeUserId = params.userId ?? null;
  if (!activeUserId) {
    const anonymousUser = await ensureAnonymousSession();
    activeUserId = anonymousUser?.id ?? null;
  }

  if (!activeUserId) {
    throw new Error("Anonymous user session is unavailable.");
  }

  const rows = params.recipes.map((recipe) => ({
    user_id: activeUserId,
    video_url: params.videoUrl ?? null,
    video_id: params.videoId ?? null,
    source_url: params.sourceUrl,
    photo_url: params.photoUrl ?? null,
    source: params.source,
    folder: null,
    folder_id: params.folderId ?? null,
    course_from: params.courseFrom ?? null,
    name: recipe.name,
    start_seconds:
      typeof recipe.start_seconds === "number" ? recipe.start_seconds : null,
    ingredients: recipe.ingredients,
    steps: recipe.steps,
  }));

  const { data, error } = await supabase
    .from("recipes")
    .insert(rows)
    .select("*");

  if (error) {
    throw error;
  }

  return (data ?? []).map((row) =>
    normalizeRecipeRow(row as Record<string, unknown>),
  );
}

export async function saveImageRecipes(params: {
  userId?: string | null;
  photoUrl: string | null;
  folder?: string | null;
  folderId?: string | null;
  recipes: ExtractedImageRecipe[];
}): Promise<Recipe[]> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error("Supabase is not configured.");
  }

  let activeUserId = params.userId ?? null;
  if (!activeUserId) {
    const anonymousUser = await ensureAnonymousSession();
    activeUserId = anonymousUser?.id ?? null;
  }

  if (!activeUserId) {
    throw new Error("Anonymous user session is unavailable.");
  }

  const folder = normalizeFolder(params.folder);
  const folderId = params.folderId ?? null;

  const rows = params.recipes.map((recipe) => ({
    user_id: activeUserId,
    video_url: null,
    video_id: null,
    photo_url: params.photoUrl,
    source: "image" as const,
    folder,
    folder_id: folderId,
    name: recipe.name,
    start_seconds: null,
    ingredients: recipe.ingredients,
    steps: recipe.steps,
  }));

  const { data, error } = await supabase
    .from("recipes")
    .insert(rows)
    .select("*");

  if (error) {
    throw error;
  }

  return (data ?? []).map((row) =>
    normalizeRecipeRow(row as Record<string, unknown>),
  );
}

export async function fetchRecipeById(
  recipeId: string,
  userId: string,
): Promise<Recipe | null> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    return null;
  }

  const { data, error } = await supabase
    .from("recipes")
    .select("*")
    .eq("id", recipeId)
    .eq("user_id", userId)
    .maybeSingle();

  if (error) {
    throw error;
  }

  if (!data) {
    return null;
  }

  return normalizeRecipeRow(data as Record<string, unknown>);
}

export async function deleteUserRecipe(
  recipeId: string,
  userId: string,
): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error("Supabase is not configured.");
  }

  const { error } = await supabase
    .from("recipes")
    .delete()
    .eq("id", recipeId)
    .eq("user_id", userId);

  if (error) {
    throw error;
  }
}

export async function createManualRecipe(params: {
  userId?: string | null;
  name: string;
  photoUrl: string | null;
  folder?: string | null;
  folderId?: string | null;
  ingredients: RecipeIngredient[];
  steps: string[];
}): Promise<Recipe> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error("Supabase is not configured.");
  }

  let activeUserId = params.userId ?? null;
  if (!activeUserId) {
    const anonymousUser = await ensureAnonymousSession();
    activeUserId = anonymousUser?.id ?? null;
  }

  if (!activeUserId) {
    throw new Error("Anonymous user session is unavailable.");
  }

  const { data, error } = await supabase
    .from("recipes")
    .insert({
      user_id: activeUserId,
      video_url: null,
      video_id: null,
      photo_url: params.photoUrl,
      source: "manual",
      folder: normalizeFolder(params.folder),
      folder_id: params.folderId ?? null,
      name: params.name,
      start_seconds: null,
      ingredients: params.ingredients,
      steps: params.steps,
    })
    .select("*")
    .single();

  if (error) {
    throw error;
  }

  return normalizeRecipeRow(data as Record<string, unknown>);
}

export async function updateUserRecipe(params: {
  recipeId: string;
  userId: string;
  name: string;
  photoUrl: string | null;
  folder?: string | null;
  folderId?: string | null;
  ingredients: RecipeIngredient[];
  steps: string[];
}): Promise<Recipe> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error("Supabase is not configured.");
  }

  const { data, error } = await supabase
    .from("recipes")
    .update({
      name: params.name,
      photo_url: params.photoUrl,
      folder: normalizeFolder(params.folder),
      folder_id: params.folderId ?? null,
      ingredients: params.ingredients,
      steps: params.steps,
      updated_at: new Date().toISOString(),
    })
    .eq("id", params.recipeId)
    .eq("user_id", params.userId)
    .select("*")
    .single();

  if (error) {
    throw error;
  }

  return normalizeRecipeRow(data as Record<string, unknown>);
}

export async function updateRecipeFolder(params: {
  recipeId: string;
  userId: string;
  folderId: string | null;
}): Promise<Recipe> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error("Supabase is not configured.");
  }

  const { data, error } = await supabase
    .from("recipes")
    .update({
      folder_id: params.folderId,
      updated_at: new Date().toISOString(),
    })
    .eq("id", params.recipeId)
    .eq("user_id", params.userId)
    .select("*")
    .single();

  if (error) {
    throw error;
  }

  return normalizeRecipeRow(data as Record<string, unknown>);
}

export async function updateRecipeCourseSuggestions(params: {
  recipeId: string;
  userId: string;
  suggestions: CourseMenuSuggestion[];
  generatedAt?: string;
}): Promise<Recipe> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error("Supabase is not configured.");
  }

  const generatedAt = params.generatedAt ?? new Date().toISOString();

  const { data, error } = await supabase
    .from("recipes")
    .update({
      course_suggestions: params.suggestions,
      course_generated_at: generatedAt,
    })
    .eq("id", params.recipeId)
    .eq("user_id", params.userId)
    .select("*")
    .single();

  if (error) {
    throw error;
  }

  return normalizeRecipeRow(data as Record<string, unknown>);
}

function parseCourseSavedMenus(value: unknown): CourseSavedMenu[] | null {
  if (!Array.isArray(value)) {
    return null;
  }
  return value.flatMap((item) => {
    if (!item || typeof item !== "object") {
      return [];
    }
    const { name, video_id } = item as { name?: unknown; video_id?: unknown };
    return typeof name === "string" && typeof video_id === "string"
      ? [{ name, video_id }]
      : [];
  });
}

/** 코스 화면 "이 코스로 할게요": 고른 다음 끼니를 첫 끼 레시피에 남긴다. */
export async function updateRecipeCourseSaved(params: {
  recipeId: string;
  userId: string;
  menus: CourseSavedMenu[];
}): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error("Supabase is not configured.");
  }
  const { error } = await supabase
    .from("recipes")
    .update({
      course_saved_menus: params.menus,
      course_saved_at: new Date().toISOString(),
    })
    .eq("id", params.recipeId)
    .eq("user_id", params.userId);
  if (error) {
    throw error;
  }
}

/** 담을 때 고른 "언제 먹을래요?" 한마디. 비우면 null. */
export async function updateRecipeWishNote(params: {
  recipeId: string;
  userId: string;
  note: string | null;
}): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error("Supabase is not configured.");
  }
  const note = params.note?.trim() ? params.note.trim().slice(0, 20) : null;
  const { error } = await supabase
    .from("recipes")
    .update({ wish_note: note })
    .eq("id", params.recipeId)
    .eq("user_id", params.userId);
  if (error) {
    throw error;
  }
}

/** "오늘 이거 먹을래요": 먹은 것으로 옮긴다. how가 null이면 다시 먹고 싶은 것으로 돌린다. */
export async function updateRecipeEaten(params: {
  recipeId: string;
  userId: string;
  how: EatenHow | null;
}): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error("Supabase is not configured.");
  }
  const { error } = await supabase
    .from("recipes")
    .update({
      eaten_how: params.how,
      eaten_at: params.how ? new Date().toISOString() : null,
    })
    .eq("id", params.recipeId)
    .eq("user_id", params.userId);
  if (error) {
    throw error;
  }
}

/**
 * 먹고 싶은 것을 바로 담는다. 레시피를 읽지 않으니 담기 횟수를 쓰지 않는다.
 * 사진 카드에서 고른 것, 복사해 온 링크, 가게 이름이 여기로 들어온다.
 */
export async function createQuickWish(params: {
  userId?: string | null;
  name: string;
  kind: WishKind;
  photoUrl?: string | null;
  videoUrl?: string | null;
  videoId?: string | null;
  sourceUrl?: string | null;
  source?: "manual" | "youtube" | "instagram" | "tiktok" | "web";
  wishNote?: string | null;
}): Promise<Recipe> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error("Supabase is not configured.");
  }

  let activeUserId = params.userId ?? null;
  if (!activeUserId) {
    const anonymousUser = await ensureAnonymousSession();
    activeUserId = anonymousUser?.id ?? null;
  }
  if (!activeUserId) {
    throw new Error("Anonymous user session is unavailable.");
  }

  const note = params.wishNote?.trim() ? params.wishNote.trim().slice(0, 20) : null;
  const { data, error } = await supabase
    .from("recipes")
    .insert({
      user_id: activeUserId,
      video_url: params.videoUrl ?? null,
      video_id: params.videoId ?? null,
      source_url: params.sourceUrl ?? params.videoUrl ?? null,
      photo_url: params.photoUrl ?? null,
      source: params.source ?? "manual",
      name: params.name.trim().slice(0, 40),
      start_seconds: null,
      ingredients: [],
      steps: [],
      kind: params.kind,
      wish_note: note,
    })
    .select("*")
    .single();

  if (error) {
    throw error;
  }

  return normalizeRecipeRow(data as Record<string, unknown>);
}

/** 가게를 담는다. */
export async function createPlaceWish(params: {
  userId?: string | null;
  name: string;
}): Promise<Recipe> {
  return createQuickWish({ ...params, kind: "place" });
}
