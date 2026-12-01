import { NextResponse } from "next/server";
import { createImportGuard, DAILY_IMPORT_LIMIT_ERROR } from "@/lib/imports";
import { extractYouTubeVideoId, toCanonicalYouTubeUrl } from "@/lib/youtube";
import { readYouTubeRecipes } from "@/lib/youtube-read";

export const maxDuration = 60;

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "요청 형식이 올바르지 않아요." },
      { status: 400 },
    );
  }

  const rawUrl =
    body && typeof body === "object" && "url" in body && typeof body.url === "string"
      ? body.url
      : "";

  if (!rawUrl.trim()) {
    return NextResponse.json(
      { error: "유튜브 링크를 입력해 주세요." },
      { status: 400 },
    );
  }

  const videoId = extractYouTubeVideoId(rawUrl);
  if (!videoId) {
    return NextResponse.json(
      {
        error:
          "올바른 유튜브 링크가 아니에요. watch, shorts, youtu.be 형식의 링크를 입력해 주세요.",
      },
      { status: 400 },
    );
  }

  const canonicalUrl = toCanonicalYouTubeUrl(videoId);

  const importGuard = await createImportGuard(request);
  if (importGuard.isLimited) {
    return NextResponse.json(
      { error: DAILY_IMPORT_LIMIT_ERROR },
      { status: 429 },
    );
  }

  const result = await readYouTubeRecipes(canonicalUrl, "[/api/read]");
  if (!result.ok) {
    await importGuard.record({
      source: "youtube",
      input: canonicalUrl,
      recipeCount: 0,
      ok: false,
    });
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  await importGuard.record({
    source: "youtube",
    input: canonicalUrl,
    recipeCount: result.recipes.length,
    ok: true,
  });

  return NextResponse.json({
    video_id: videoId,
    video_url: canonicalUrl,
    recipes: result.recipes,
    cached: result.cached,
  });
}
