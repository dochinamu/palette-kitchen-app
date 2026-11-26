import { NextResponse } from "next/server";
import { createImportGuard, DAILY_IMPORT_LIMIT_ERROR } from "@/lib/imports";
import { extractYouTubeVideoId, toCanonicalYouTubeUrl } from "@/lib/youtube";
import { readYouTubeRecipes } from "@/lib/youtube-read";

export const maxDuration = 60;

type ClassifiedInput =
  | { kind: "youtube"; videoId: string; url: string }
  | { kind: "instagram"; url: string }
  | { kind: "tiktok"; url: string }
  | { kind: "web"; url: string }
  | { kind: "text"; text: string };

function tryParseHttpUrl(trimmed: string): URL | null {
  if (/\s/.test(trimmed)) {
    return null;
  }

  const hasProtocol = /^https?:\/\//i.test(trimmed);
  const looksLikeKnownDomain =
    /^(www\.|m\.|music\.)?(youtube\.com|youtu\.be|instagram\.com|tiktok\.com|vm\.tiktok\.com|vt\.tiktok\.com)\//i.test(
      trimmed,
    );

  if (!hasProtocol && !looksLikeKnownDomain) {
    return null;
  }

  try {
    const parsed = new URL(hasProtocol ? trimmed : `https://${trimmed}`);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function classifyImportInput(rawInput: string): ClassifiedInput {
  const trimmed = rawInput.trim();
  const parsedUrl = tryParseHttpUrl(trimmed);

  if (!parsedUrl) {
    return { kind: "text", text: trimmed };
  }

  const host = parsedUrl.hostname.toLowerCase();

  if (
    host === "youtube.com" ||
    host.endsWith(".youtube.com") ||
    host === "youtu.be" ||
    host.endsWith(".youtu.be")
  ) {
    const videoId = extractYouTubeVideoId(parsedUrl.toString());
    if (videoId) {
      return {
        kind: "youtube",
        videoId,
        url: toCanonicalYouTubeUrl(videoId),
      };
    }
  }

  if (host === "instagram.com" || host.endsWith(".instagram.com")) {
    return { kind: "instagram", url: parsedUrl.toString() };
  }

  if (host === "tiktok.com" || host.endsWith(".tiktok.com")) {
    return { kind: "tiktok", url: parsedUrl.toString() };
  }

  return { kind: "web", url: parsedUrl.toString() };
}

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

  const rawInput =
    body &&
    typeof body === "object" &&
    "input" in body &&
    typeof body.input === "string"
      ? body.input
      : body &&
          typeof body === "object" &&
          "url" in body &&
          typeof body.url === "string"
        ? body.url
        : "";

  const trimmed = rawInput.trim();
  if (!trimmed) {
    return NextResponse.json(
      { error: "링크나 레시피 글을 붙여넣어 주세요." },
      { status: 400 },
    );
  }

  const classified = classifyImportInput(trimmed);

  const importGuard = await createImportGuard(request);
  if (importGuard.isLimited) {
    return NextResponse.json(
      { error: DAILY_IMPORT_LIMIT_ERROR },
      { status: 429 },
    );
  }

  if (classified.kind === "youtube") {
    const result = await readYouTubeRecipes(classified.url, "[/api/import]");
    if (!result.ok) {
      await importGuard.record({
        source: "youtube",
        input: classified.url,
        recipeCount: 0,
        ok: false,
      });
      return NextResponse.json(
        { error: result.error },
        { status: result.status },
      );
    }

    await importGuard.record({
      source: "youtube",
      input: classified.url,
      recipeCount: result.recipes.length,
      ok: true,
    });

    return NextResponse.json({
      source: "youtube",
      source_url: classified.url,
      video_id: classified.videoId,
      video_url: classified.url,
      recipes: result.recipes,
    });
  }

  if (classified.kind === "instagram") {
    return NextResponse.json(
      {
        error:
          "이 게시물에서 레시피를 찾지 못했어요. 화면을 캡처해서 사진으로 추가해 보세요",
        suggestPhoto: true,
      },
      { status: 422 },
    );
  }

  if (classified.kind === "tiktok") {
    return NextResponse.json(
      {
        error:
          "이 영상에서 레시피를 찾지 못했어요. 화면을 캡처해서 사진으로 추가해 보세요",
        suggestPhoto: true,
      },
      { status: 501 },
    );
  }

  if (classified.kind === "web") {
    return NextResponse.json(
      {
        error:
          "이 페이지를 열 수 없어요. 레시피 부분을 캡처해서 사진으로 추가해 보세요",
        suggestPhoto: true,
      },
      { status: 501 },
    );
  }

  return NextResponse.json(
    { error: "글에서 레시피를 읽는 기능은 준비 중이에요." },
    { status: 501 },
  );
}
