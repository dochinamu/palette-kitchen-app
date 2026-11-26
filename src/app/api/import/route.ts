import { NextResponse } from "next/server";
import { createImportGuard, DAILY_IMPORT_LIMIT_ERROR } from "@/lib/imports";
import { readRecipesFromText } from "@/lib/text-read";
import { readRecipesFromWebPage } from "@/lib/web-read";
import { extractYouTubeVideoId, toCanonicalYouTubeUrl } from "@/lib/youtube";
import { readYouTubeRecipes } from "@/lib/youtube-read";

export const maxDuration = 60;

const INSTAGRAM_EMPTY_ERROR =
  "이 게시물에서 레시피를 찾지 못했어요. 화면을 캡처해서 사진으로 추가해 보세요";
const TIKTOK_EMPTY_ERROR =
  "이 영상에서 레시피를 찾지 못했어요. 화면을 캡처해서 사진으로 추가해 보세요";

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex: string) =>
      String.fromCodePoint(Number.parseInt(hex, 16)),
    )
    .replace(/&#(\d+);/g, (_m, dec: string) =>
      String.fromCodePoint(Number.parseInt(dec, 10)),
    );
}

function extractInstagramCaption(payload: {
  title?: unknown;
  html?: unknown;
}): string {
  const title =
    typeof payload.title === "string" ? payload.title.trim() : "";

  const html = typeof payload.html === "string" ? payload.html : "";
  const strippedHtml = decodeHtmlEntities(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<svg[\s\S]*?<\/svg>/gi, " ")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(p|div|li|blockquote)>/gi, "\n")
      .replace(/<[^>]+>/g, " "),
  )
    .replace(/View this post on Instagram/gi, "")
    .replace(/A post shared by[^\n]*/gi, "")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  if (title && strippedHtml && !strippedHtml.includes(title)) {
    return `${title}\n\n${strippedHtml}`.trim();
  }

  return title || strippedHtml;
}

async function fetchInstagramCaption(postUrl: string): Promise<string | null> {
  const metaToken = process.env.META_ACCESS_TOKEN?.trim();
  const params = new URLSearchParams({ url: postUrl });
  if (metaToken) {
    params.set("access_token", metaToken);
  }

  const endpoint = `https://graph.facebook.com/v25.0/instagram_oembed?${params.toString()}`;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 15_000);

  try {
    const response = await fetch(endpoint, {
      signal: controller.signal,
      headers: {
        Accept: "application/json",
      },
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => "");
      console.error("[/api/import:instagram] oEmbed error:", {
        status: response.status,
        body: errorText.slice(0, 300),
      });
      return null;
    }

    const payload = (await response.json()) as {
      title?: unknown;
      html?: unknown;
    };
    const caption = extractInstagramCaption(payload);
    return caption.length > 0 ? caption : null;
  } catch (error) {
    console.error("[/api/import:instagram] oEmbed fetch failed:", error);
    return null;
  } finally {
    clearTimeout(timeoutId);
  }
}

async function fetchTikTokOEmbed(videoUrl: string): Promise<{
  title: string | null;
  thumbnailUrl: string | null;
} | null> {
  const endpoint = `https://www.tiktok.com/oembed?url=${encodeURIComponent(videoUrl)}`;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 15_000);

  try {
    const response = await fetch(endpoint, {
      signal: controller.signal,
      headers: {
        Accept: "application/json",
      },
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => "");
      console.error("[/api/import:tiktok] oEmbed error:", {
        status: response.status,
        body: errorText.slice(0, 300),
      });
      return null;
    }

    const payload = (await response.json()) as {
      title?: unknown;
      thumbnail_url?: unknown;
    };

    const title =
      typeof payload.title === "string" && payload.title.trim().length > 0
        ? payload.title.trim()
        : null;
    const thumbnailUrl =
      typeof payload.thumbnail_url === "string" &&
      /^https?:\/\//i.test(payload.thumbnail_url.trim())
        ? payload.thumbnail_url.trim()
        : null;

    return { title, thumbnailUrl };
  } catch (error) {
    console.error("[/api/import:tiktok] oEmbed fetch failed:", error);
    return null;
  } finally {
    clearTimeout(timeoutId);
  }
}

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
    const caption = await fetchInstagramCaption(classified.url);
    if (!caption) {
      await importGuard.record({
        source: "instagram",
        input: classified.url,
        recipeCount: 0,
        ok: false,
      });
      return NextResponse.json(
        { error: INSTAGRAM_EMPTY_ERROR, suggestPhoto: true },
        { status: 422 },
      );
    }

    const result = await readRecipesFromText(caption, "[/api/import:instagram]");
    if (!result.ok) {
      await importGuard.record({
        source: "instagram",
        input: classified.url,
        recipeCount: 0,
        ok: false,
      });
      return NextResponse.json(
        {
          error: result.isEmptyResult ? INSTAGRAM_EMPTY_ERROR : result.error,
          suggestPhoto: Boolean(result.isEmptyResult),
        },
        { status: result.status },
      );
    }

    await importGuard.record({
      source: "instagram",
      input: classified.url,
      recipeCount: result.recipes.length,
      ok: true,
    });

    return NextResponse.json({
      source: "instagram",
      source_url: classified.url,
      recipes: result.recipes,
    });
  }

  if (classified.kind === "tiktok") {
    const oembed = await fetchTikTokOEmbed(classified.url);
    if (!oembed?.title) {
      await importGuard.record({
        source: "tiktok",
        input: classified.url,
        recipeCount: 0,
        ok: false,
      });
      return NextResponse.json(
        { error: TIKTOK_EMPTY_ERROR, suggestPhoto: true },
        { status: 422 },
      );
    }

    const result = await readRecipesFromText(oembed.title, "[/api/import:tiktok]");
    if (!result.ok) {
      await importGuard.record({
        source: "tiktok",
        input: classified.url,
        recipeCount: 0,
        ok: false,
      });
      return NextResponse.json(
        {
          error: result.isEmptyResult ? TIKTOK_EMPTY_ERROR : result.error,
          suggestPhoto: Boolean(result.isEmptyResult),
        },
        { status: result.status },
      );
    }

    await importGuard.record({
      source: "tiktok",
      input: classified.url,
      recipeCount: result.recipes.length,
      ok: true,
    });

    return NextResponse.json({
      source: "tiktok",
      source_url: classified.url,
      thumbnail_url: oembed.thumbnailUrl,
      recipes: result.recipes,
    });
  }

  if (classified.kind === "web") {
    const result = await readRecipesFromWebPage(classified.url);
    if (!result.ok) {
      await importGuard.record({
        source: "web",
        input: classified.url,
        recipeCount: 0,
        ok: false,
      });
      return NextResponse.json(
        { error: result.error, suggestPhoto: result.suggestPhoto },
        { status: result.status },
      );
    }

    await importGuard.record({
      source: "web",
      input: classified.url,
      recipeCount: result.recipes.length,
      ok: true,
    });

    return NextResponse.json({
      source: "web",
      source_url: classified.url,
      thumbnail_url: result.thumbnailUrl,
      recipes: result.recipes,
    });
  }

  const textPreview = classified.text.slice(0, 200);
  const textResult = await readRecipesFromText(
    classified.text,
    "[/api/import:text]",
  );
  if (!textResult.ok) {
    await importGuard.record({
      source: "text",
      input: textPreview,
      recipeCount: 0,
      ok: false,
    });
    return NextResponse.json(
      { error: textResult.error },
      { status: textResult.status },
    );
  }

  await importGuard.record({
    source: "text",
    input: textPreview,
    recipeCount: textResult.recipes.length,
    ok: true,
  });

  return NextResponse.json({
    source: "text",
    source_url: null,
    recipes: textResult.recipes,
  });
}
