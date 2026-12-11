import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  isCourseMenuLevel,
  type CourseMenuSuggestion,
  type CourseVideo,
  type ExtractedRecipe,
} from "@/types/recipe";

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

// 첫 화면 예시 코스(TonightFunnel의 EXAMPLE_COURSES)에 쓰인 첫 끼 영상: 양배추볶음, 두부찌개.
// 이 영상으로 담으면 세 칸 이전에 찾아 둔 예전 코스를 그대로 다시 쓴다(12/12 결정).
export const EXAMPLE_COURSE_VIDEO_IDS: readonly string[] = ["x3sDN1EAjnc", "2KoUycJinko"];

export function isExampleCourseVideo(videoId: string | null | undefined): boolean {
  return !!videoId && EXAMPLE_COURSE_VIDEO_IDS.includes(videoId);
}

/**
 * 같은 영상으로 담긴 첫 끼에 이미 찾아 둔 다음 끼니가 있으면 그걸 다시 쓴다(12/8).
 * 광고로 온 사람은 모두 같은 영상으로 시작하니 Gemini를 부르지 않는다. 없으면 null.
 * 12/12부터는 세 칸(거의 그대로, 살짝 다르게, 완전 새롭게)이 붙은 코스만 다시 쓴다.
 * 단, 첫 화면 예시 코스의 영상(EXAMPLE_COURSE_VIDEO_IDS)은 예시 화면과 담은 뒤 화면이 같도록 예전 코스를 그대로 쓴다.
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
      .limit(20);
    if (error) {
      console.error("[course-cache] Failed to read:", error.message);
      return null;
    }
    // 12/12부터 다음 끼니를 세 칸(level)으로 나눠 찾는다. 칸이 붙은 코스 가운데 가장 먼저 찾은 것을 쓴다.
    const toList = (value: unknown) =>
      Array.isArray(value)
        ? (value as CourseMenuSuggestion[]).filter(
            (menu) => menu && typeof menu.name === "string" && menu.video?.video_id,
          )
        : [];
    if (isExampleCourseVideo(videoId)) {
      // 예시 코스 영상은 12/12 이전처럼 가장 먼저 찾은 코스를 쓰고, 첫 끼 이름의 재료를 잇는 메뉴만 남긴다.
      const first = toList(data?.[0]?.course_suggestions);
      if (first.length === 0) {
        return null;
      }
      const name = recipeName.replace(/\s+/g, "");
      const main = first.filter((menu) =>
        (menu.reused_ingredients ?? []).some(
          (ingredient) => ingredient && name.includes(ingredient.replace(/\s+/g, "")),
        ),
      );
      return main.length > 0 ? main : first;
    }
    const list =
      (data ?? [])
        .map((row) => toList(row.course_suggestions))
        .find((menus) => menus.length > 0 && menus.every((menu) => isCourseMenuLevel(menu.level))) ??
      [];
    if (list.length === 0) {
      return null;
    }
    // 세 칸을 그대로 보여 줘야 해서 칸을 빼는 거르기는 하지 않는다(주재료 조건은 프롬프트가 건다).
    void recipeName;
    return list;
  } catch (error) {
    console.error("[course-cache] Failed to read:", error);
    return null;
  }
}
