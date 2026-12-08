import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { CourseMenuSuggestion, CourseVideo, ExtractedRecipe } from "@/types/recipe";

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

// 12/3 새벽 주재료 지시(6ec5766) 무렵부터 찾은 다음 끼니만 다시 쓴다.
const SHARED_COURSE_SINCE = "2026-12-03T00:00:00+09:00";

/**
 * 같은 영상으로 담긴 첫 끼에 이미 찾아 둔 다음 끼니가 있으면 그걸 다시 쓴다(12/8).
 * 광고로 온 사람은 모두 같은 영상으로 시작하니 Gemini를 부르지 않는다. 없으면 null.
 * 첫 끼 이름에 들어 있는 재료를 이어 쓰는 메뉴만 남긴다(양파볶음처럼 곁재료로 새는 것 빼기).
 */
export async function getSharedCourseMenus(
  videoId: string,
  recipeName: string,
): Promise<CourseMenuSuggestion[] | null> {
  const supabase = getAdminClient();
  if (!supabase || !videoId) {
    return null;
  }
  try {
    const { data, error } = await supabase
      .from("recipes")
      .select("course_suggestions")
      .eq("video_id", videoId)
      .is("course_from", null)
      .not("course_suggestions", "is", null)
      .gte("course_generated_at", SHARED_COURSE_SINCE)
      // 가장 먼저 찾은 코스를 쓴다. 그래야 같은 영상이면 누구에게나 같은 코스가 나오고,
      // 예시 코스 화면(두부: recipes 2a35f162)과 담은 뒤 보이는 다음 끼니가 같다.
      .order("course_generated_at", { ascending: true })
      .limit(1)
      .maybeSingle();
    if (error) {
      console.error("[course-cache] Failed to read:", error.message);
      return null;
    }
    const list = Array.isArray(data?.course_suggestions)
      ? (data.course_suggestions as CourseMenuSuggestion[]).filter(
          (menu) => menu && typeof menu.name === "string" && menu.video?.video_id,
        )
      : [];
    if (list.length === 0) {
      return null;
    }
    const name = recipeName.replace(/\s+/g, "");
    const main = list.filter((menu) =>
      (menu.reused_ingredients ?? []).some(
        (ingredient) => ingredient && name.includes(ingredient.replace(/\s+/g, "")),
      ),
    );
    return main.length > 0 ? main : list;
  } catch (error) {
    console.error("[course-cache] Failed to read:", error);
    return null;
  }
}
