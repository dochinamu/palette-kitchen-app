import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getCachedMenuVideos, saveMenuVideos } from "@/lib/read-cache";
import { searchYouTubeRecipeVideos } from "@/lib/youtube-search";
import type { CourseVideo } from "@/types/recipe";

export const maxDuration = 30;

const MAX_MENU_LENGTH = 30;
const MAX_VIDEOS = 5;
const CACHE_TTL_MS = 6 * 60 * 60 * 1000;
// 같은 메뉴는 이 기간 동안 누가 찾든 같은 영상으로 간다(Supabase menu_video_cache).
const SHARED_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

// 같은 메뉴를 여러 사람이 찾을 때 유튜브 할당량을 아끼려고, 서버가 떠 있는 동안만 결과를 잠깐 둔다.
const searchCache = new Map<string, { at: number; videos: CourseVideo[] }>();

function extractBearerToken(request: Request): string | null {
  const header = request.headers.get("authorization");
  if (!header) {
    return null;
  }
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match?.[1]?.trim() || null;
}

function normalizeMenuKey(menu: string): string {
  // "김치 찌개"와 "김치찌개"를 같은 메뉴로 본다.
  return menu.replace(/\s+/g, "").trim().toLowerCase();
}

export async function POST(request: Request) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const accessToken = extractBearerToken(request);

  if (!supabaseUrl || !supabaseAnonKey || !accessToken) {
    return NextResponse.json({ error: "로그인이 필요해요." }, { status: 401 });
  }

  const supabase = createClient(supabaseUrl, supabaseAnonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser(accessToken);

  if (userError || !user) {
    return NextResponse.json({ error: "로그인이 필요해요." }, { status: 401 });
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

  const rawMenu =
    body && typeof body === "object" && "menu" in body
      ? (body as { menu?: unknown }).menu
      : null;
  const menu = typeof rawMenu === "string" ? rawMenu.trim() : "";

  if (!menu || menu.length > MAX_MENU_LENGTH) {
    return NextResponse.json(
      { error: "메뉴 이름을 다시 써 주세요." },
      { status: 400 },
    );
  }

  const cacheKey = normalizeMenuKey(menu);
  const cached = searchCache.get(cacheKey);
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) {
    return NextResponse.json({ videos: cached.videos });
  }

  const shared = await getCachedMenuVideos(cacheKey, SHARED_CACHE_TTL_MS);
  if (shared) {
    searchCache.set(cacheKey, { at: Date.now(), videos: shared });
    return NextResponse.json({ videos: shared });
  }

  const result = await searchYouTubeRecipeVideos(menu, MAX_VIDEOS);

  if (!result.ok) {
    return NextResponse.json(
      {
        error: result.quotaExceeded
          ? "지금은 영상을 찾을 수 없어요. 잠시 뒤에 다시 찾아 주세요."
          : result.error,
      },
      { status: result.quotaExceeded ? 503 : 502 },
    );
  }

  if (result.videos.length > 0) {
    searchCache.set(cacheKey, { at: Date.now(), videos: result.videos });
    await saveMenuVideos(cacheKey, result.videos);
  }

  return NextResponse.json({ videos: result.videos });
}
