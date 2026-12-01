import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { CourseVideo, ExtractedRecipe } from "@/types/recipe";

/**
 * 유튜브 영상 읽은 결과를 모두가 같이 쓰는 캐시(youtube_read_cache, 010 마이그레이션).
 * 서버에서만 SUPABASE_SERVICE_ROLE_KEY로 읽고 쓴다. 키가 없거나 실패하면 캐시 없이 평소처럼 읽는다.
 */

let adminClient: SupabaseClient | null | undefined;

function getAdminClient(): SupabaseClient | null {
  if (adminClient !== undefined) {
    return adminClient;
  }
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  adminClient =
    url && serviceKey
      ? createClient(url, serviceKey, {
          auth: { persistSession: false, autoRefreshToken: false },
        })
      : null;
  return adminClient;
}

function isRecipeList(value: unknown): value is ExtractedRecipe[] {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.every(
      (item) =>
        item &&
        typeof item === "object" &&
        typeof (item as { name?: unknown }).name === "string" &&
        Array.isArray((item as { ingredients?: unknown }).ingredients) &&
        Array.isArray((item as { steps?: unknown }).steps),
    )
  );
}

export async function getCachedRecipes(videoId: string): Promise<ExtractedRecipe[] | null> {
  const supabase = getAdminClient();
  if (!supabase) {
    return null;
  }
  try {
    const { data, error } = await supabase
      .from("youtube_read_cache")
      .select("recipes, hits")
      .eq("video_id", videoId)
      .maybeSingle();
    if (error) {
      console.error("[read-cache] Failed to read cache:", error.message);
      return null;
    }
    if (!data || !isRecipeList(data.recipes)) {
      return null;
    }
    void supabase
      .from("youtube_read_cache")
      .update({ hits: (data.hits ?? 0) + 1, last_hit_at: new Date().toISOString() })
      .eq("video_id", videoId)
      .then(({ error: updateError }) => {
        if (updateError) {
          console.error("[read-cache] Failed to count hit:", updateError.message);
        }
      });
    return data.recipes;
  } catch (error) {
    console.error("[read-cache] Failed to read cache:", error);
    return null;
  }
}

export async function saveCachedRecipes(
  videoId: string,
  recipes: ExtractedRecipe[],
): Promise<void> {
  const supabase = getAdminClient();
  if (!supabase || recipes.length === 0) {
    return;
  }
  try {
    const { error } = await supabase
      .from("youtube_read_cache")
      .upsert({ video_id: videoId, recipes }, { onConflict: "video_id", ignoreDuplicates: true });
    if (error) {
      console.error("[read-cache] Failed to save cache:", error.message);
    }
  } catch (error) {
    console.error("[read-cache] Failed to save cache:", error);
  }
}

/**
 * 메뉴 이름으로 찾은 영상 목록을 모두가 같이 쓰는 캐시(menu_video_cache, 011 마이그레이션).
 * 같은 메뉴는 누가 찾든 같은 영상으로 가게 해서, 두 번째 사람부터 youtube_read_cache에 걸리게 한다.
 */
export async function getCachedMenuVideos(
  menuKey: string,
  maxAgeMs: number,
): Promise<CourseVideo[] | null> {
  const supabase = getAdminClient();
  if (!supabase) {
    return null;
  }
  try {
    const { data, error } = await supabase
      .from("menu_video_cache")
      .select("videos, updated_at")
      .eq("menu_key", menuKey)
      .maybeSingle();
    if (error) {
      console.error("[menu-cache] Failed to read cache:", error.message);
      return null;
    }
    if (!data || !Array.isArray(data.videos) || data.videos.length === 0) {
      return null;
    }
    const age = Date.now() - new Date(data.updated_at as string).getTime();
    if (!(age < maxAgeMs)) {
      return null;
    }
    return data.videos as CourseVideo[];
  } catch (error) {
    console.error("[menu-cache] Failed to read cache:", error);
    return null;
  }
}

export async function saveMenuVideos(menuKey: string, videos: CourseVideo[]): Promise<void> {
  const supabase = getAdminClient();
  if (!supabase || videos.length === 0) {
    return;
  }
  try {
    const { error } = await supabase
      .from("menu_video_cache")
      .upsert(
        { menu_key: menuKey, videos, updated_at: new Date().toISOString() },
        { onConflict: "menu_key" },
      );
    if (error) {
      console.error("[menu-cache] Failed to save cache:", error.message);
    }
  } catch (error) {
    console.error("[menu-cache] Failed to save cache:", error);
  }
}
