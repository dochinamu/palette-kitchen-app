import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { suggestCourseMenus } from "@/lib/course-menus";
import { getSharedCourseMenus, isExampleCourseVideo } from "@/lib/read-cache";
import { getKstTodayStartIso, isUnlimitedUser } from "@/lib/imports";
import { searchYouTubeRecipeVideos } from "@/lib/youtube-search";
import {
  COURSE_MENU_LEVELS,
  type CourseMenuSuggestion,
  type RecipeIngredient,
} from "@/types/recipe";

export const maxDuration = 60;

const DAILY_COURSE_LIMIT = 5;
const DAILY_COURSE_LIMIT_ERROR =
  "오늘은 코스를 더 만들 수 없어요. 내일 다시 시도해 주세요.";
const COURSE_EMPTY_ERROR = "다음 끼니 메뉴를 찾지 못했어요";
const MAX_COURSE_MENUS = 3;

function extractBearerToken(request: Request): string | null {
  const header = request.headers.get("authorization");
  if (!header) {
    return null;
  }

  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match?.[1]?.trim() || null;
}

function parseRequestIngredients(value: unknown): RecipeIngredient[] {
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

export async function POST(request: Request) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const accessToken = extractBearerToken(request);

  if (!supabaseUrl || !supabaseAnonKey || !accessToken) {
    return NextResponse.json(
      { error: "로그인이 필요해요." },
      { status: 401 },
    );
  }

  const supabase = createClient(supabaseUrl, supabaseAnonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
    global: {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
  });

  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser(accessToken);

  if (userError || !user) {
    return NextResponse.json(
      { error: "로그인이 필요해요." },
      { status: 401 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "요청 형식이 올바르지 않아요." },
      { status: 400 },
    );
  }

  const rawBody =
    body && typeof body === "object"
      ? (body as {
          recipeId?: unknown;
          name?: unknown;
          ingredients?: unknown;
        })
      : {};

  const recipeName =
    typeof rawBody.name === "string" ? rawBody.name.trim() : "";
  const ingredients = parseRequestIngredients(rawBody.ingredients);

  if (!recipeName || ingredients.length === 0) {
    return NextResponse.json(
      { error: COURSE_EMPTY_ERROR },
      { status: 400 },
    );
  }

  if (!isUnlimitedUser(user.id)) {
    const todayStartIso = getKstTodayStartIso();
    const { count, error: countError } = await supabase
      .from("recipes")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id)
      .gte("course_generated_at", todayStartIso);

    if (countError) {
      console.error("[/api/course] Failed to count daily courses:", countError);
    } else if ((count ?? 0) >= DAILY_COURSE_LIMIT) {
      return NextResponse.json(
        { error: DAILY_COURSE_LIMIT_ERROR },
        { status: 429 },
      );
    }
  }

  const sourceRecipeId =
    typeof rawBody.recipeId === "string" ? rawBody.recipeId.trim() : "";
  let sourceVideoId: string | null = null;
  if (sourceRecipeId) {
    const { data: sourceRecipe } = await supabase
      .from("recipes")
      .select("video_id")
      .eq("id", sourceRecipeId)
      .maybeSingle();
    if (sourceRecipe && typeof sourceRecipe.video_id === "string") {
      sourceVideoId = sourceRecipe.video_id;
    }
  }

  // 같은 영상의 첫 끼에 찾아 둔 다음 끼니가 있으면 Gemini 없이 그대로 쓴다.
  if (sourceVideoId) {
    const shared = await getSharedCourseMenus(sourceVideoId, recipeName);
    const reusable = (shared ?? []).filter(
      (menu) => menu.video?.video_id !== sourceVideoId,
    );
    // 세 칸(level)으로 나누기 전(12/12 이전)에 찾은 코스는 다시 쓰지 않고 새로 찾는다.
    // 첫 화면 예시 코스 영상은 예시와 같도록 예전 코스를 그대로 쓴다.
    if (
      reusable.length > 0 &&
      (isExampleCourseVideo(sourceVideoId) || reusable.every((menu) => menu.level))
    ) {
      return NextResponse.json({
        menus: reusable.slice(0, MAX_COURSE_MENUS),
        cached: true,
      });
    }
  }

  const menuResult = await suggestCourseMenus({
    name: recipeName,
    ingredients,
    logPrefix: "[/api/course]",
  });

  if (!menuResult.ok) {
    return NextResponse.json(
      { error: menuResult.error },
      { status: menuResult.status },
    );
  }

  const withVideo: CourseMenuSuggestion[] = [];
  const withoutVideo: CourseMenuSuggestion[] = [];
  let quotaExceeded = false;

  // 첫 끼 영상과, 앞 메뉴에 이미 붙인 영상은 다시 쓰지 않는다.
  // (닭가슴살 덮밥 다음 끼니 "닭가슴살 볶음밥"이 첫 끼와 같은 영상으로 잡혀 코스 화면에서 사라진 적이 있다.)
  const usedVideoIds = new Set<string>();
  if (sourceVideoId) {
    usedVideoIds.add(sourceVideoId);
  }

  // 칸(거의 그대로 / 살짝 다르게 / 완전 새롭게)마다 영상이 있는 메뉴 하나를 고른다.
  // 첫 후보에 영상이 없을 때만 같은 칸의 다음 후보를 찾는다(검색 횟수를 아끼려고).
  for (const level of COURSE_MENU_LEVELS) {
    const candidates = menuResult.menus.filter((menu) => menu.level === level);
    let found = false;

    for (const candidate of candidates) {
      if (quotaExceeded) {
        break;
      }

      let searchResult;
      try {
        searchResult = await searchYouTubeRecipeVideos(candidate.name, 5);
      } catch (error) {
        console.error("[/api/course] YouTube search setup error:", error);
        const message =
          error instanceof Error && error.message.includes("YOUTUBE_API_KEY")
            ? "서버에 YouTube API 키가 설정되어 있지 않아요."
            : "유튜브 영상을 찾는 중 문제가 생겼어요.";
        return NextResponse.json({ error: message }, { status: 500 });
      }

      if (searchResult.quotaExceeded) {
        quotaExceeded = true;
        break;
      }

      const video = searchResult.ok
        ? (searchResult.videos.find((item) => !usedVideoIds.has(item.video_id)) ?? null)
        : null;
      if (video) {
        usedVideoIds.add(video.video_id);
        withVideo.push({ ...candidate, video });
        found = true;
        break;
      }
    }

    if (!found && candidates[0]) {
      withoutVideo.push({ ...candidates[0], video: null });
    }
  }

  if (withVideo.length === 0 && !quotaExceeded) {
    return NextResponse.json(
      { error: COURSE_EMPTY_ERROR },
      { status: 422 },
    );
  }

  const menus = [...withVideo, ...withoutVideo].slice(0, MAX_COURSE_MENUS);
  if (menus.length === 0) {
    return NextResponse.json(
      { error: COURSE_EMPTY_ERROR },
      { status: 422 },
    );
  }

  return NextResponse.json({ menus });
}
