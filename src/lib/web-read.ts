import { readRecipesFromText } from "@/lib/text-read";
import type { ImportedRecipeItem, RecipeIngredient } from "@/types/recipe";

const WEB_FETCH_TIMEOUT_MS = 15_000;
const MAX_HTML_CHARS = 2_000_000;

export const WEB_FETCH_FAILED_ERROR =
  "이 페이지를 열 수 없어요. 레시피 부분을 캡처해서 사진으로 추가해 보세요";
export const WEB_EMPTY_RECIPE_ERROR =
  "이 페이지에서 레시피를 찾지 못했어요. 레시피 부분을 캡처해서 사진으로 추가해 보세요";

function isSafePublicUrl(rawUrl: string): URL | null {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return null;
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return null;
  }

  const host = parsed.hostname.toLowerCase();
  if (
    host === "localhost" ||
    host === "127.0.0.1" ||
    host === "::1" ||
    host === "0.0.0.0" ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^169\.254\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
  ) {
    return null;
  }

  return parsed;
}

/**
 * Rewrites desktop Naver Blog URLs to their mobile equivalents so the actual
 * post body is directly present in the HTML response instead of an iframe.
 */
export function rewriteWebFetchUrl(rawUrl: string): string {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return rawUrl;
  }

  const host = parsed.hostname.toLowerCase();
  if (host === "blog.naver.com" || host === "www.blog.naver.com") {
    const segments = parsed.pathname.split("/").filter(Boolean);
    if (segments.length >= 2 && /^\d+$/.test(segments[1])) {
      return `https://m.blog.naver.com/${segments[0]}/${segments[1]}`;
    }

    const blogId = parsed.searchParams.get("blogId");
    const logNo = parsed.searchParams.get("logNo");
    if (blogId && logNo) {
      return `https://m.blog.naver.com/${blogId}/${logNo}`;
    }
  }

  return parsed.toString();
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex: string) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : "";
    })
    .replace(/&#(\d+);/g, (_m, dec: string) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : "";
    });
}

function resolveImageUrl(raw: string | null | undefined, baseUrl: string): string | null {
  if (!raw) {
    return null;
  }
  const trimmed = decodeHtmlEntities(raw).trim();
  if (!trimmed) {
    return null;
  }

  try {
    const resolved = new URL(trimmed, baseUrl);
    if (resolved.protocol === "http:" || resolved.protocol === "https:") {
      return resolved.toString();
    }
  } catch {
    return null;
  }
  return null;
}

function extractOgImage(html: string, baseUrl: string): string | null {
  const metaTagRegex = /<meta\b[^>]*>/gi;
  let match: RegExpExecArray | null;

  while ((match = metaTagRegex.exec(html)) !== null) {
    const tag = match[0];
    const propMatch =
      /(?:property|name)\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(tag);
    const propValue = (propMatch?.[1] ?? propMatch?.[2] ?? "").toLowerCase();
    if (propValue !== "og:image" && propValue !== "twitter:image") {
      continue;
    }

    const contentMatch = /content\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(tag);
    const contentValue = contentMatch?.[1] ?? contentMatch?.[2] ?? "";
    const resolved = resolveImageUrl(contentValue, baseUrl);
    if (resolved) {
      return resolved;
    }
  }

  return null;
}

function isRecipeType(typeValue: unknown): boolean {
  if (typeof typeValue === "string") {
    return typeValue.toLowerCase() === "recipe" || typeValue.toLowerCase().endsWith("/recipe");
  }
  if (Array.isArray(typeValue)) {
    return typeValue.some((item) => isRecipeType(item));
  }
  return false;
}

function collectRecipeNodes(node: unknown, found: Record<string, unknown>[]) {
  if (!node || typeof node !== "object") {
    return;
  }

  if (Array.isArray(node)) {
    for (const item of node) {
      collectRecipeNodes(item, found);
    }
    return;
  }

  const obj = node as Record<string, unknown>;
  if (isRecipeType(obj["@type"])) {
    found.push(obj);
    return;
  }

  if (Array.isArray(obj["@graph"])) {
    collectRecipeNodes(obj["@graph"], found);
  }
}

function stripTagsToLine(text: string): string {
  return decodeHtmlEntities(text.replace(/<[^>]+>/g, " "))
    .replace(/\s+/g, " ")
    .trim();
}

function extractStepsFromInstructions(raw: unknown): string[] {
  const steps: string[] = [];

  function walk(node: unknown) {
    if (!node) {
      return;
    }

    if (typeof node === "string") {
      const lines = node
        .split(/\r?\n/)
        .map((line) => stripTagsToLine(line))
        .filter((line) => line.length > 0);
      steps.push(...lines);
      return;
    }

    if (Array.isArray(node)) {
      for (const item of node) {
        walk(item);
      }
      return;
    }

    if (typeof node === "object") {
      const obj = node as Record<string, unknown>;
      if (Array.isArray(obj.itemListElement)) {
        walk(obj.itemListElement);
        return;
      }

      const text =
        typeof obj.text === "string"
          ? stripTagsToLine(obj.text)
          : typeof obj.name === "string"
            ? stripTagsToLine(obj.name)
            : "";
      if (text) {
        steps.push(text);
      }
    }
  }

  walk(raw);
  return steps;
}

function extractImageFromJsonLd(raw: unknown, baseUrl: string): string | null {
  if (typeof raw === "string") {
    return resolveImageUrl(raw, baseUrl);
  }
  if (Array.isArray(raw)) {
    for (const item of raw) {
      const found = extractImageFromJsonLd(item, baseUrl);
      if (found) {
        return found;
      }
    }
    return null;
  }
  if (raw && typeof raw === "object") {
    const obj = raw as Record<string, unknown>;
    if (typeof obj.url === "string") {
      return resolveImageUrl(obj.url, baseUrl);
    }
  }
  return null;
}

function extractSchemaOrgRecipes(
  html: string,
  baseUrl: string,
): { recipes: ImportedRecipeItem[]; fallbackImage: string | null } {
  const scriptRegex =
    /<script\b[^>]*type\s*=\s*(?:"application\/ld\+json"|'application\/ld\+json')[^>]*>([\s\S]*?)<\/script>/gi;
  const recipeNodes: Record<string, unknown>[] = [];

  let match: RegExpExecArray | null;
  while ((match = scriptRegex.exec(html)) !== null) {
    const rawJson = match[1]?.trim();
    if (!rawJson) {
      continue;
    }
    try {
      const parsed = JSON.parse(rawJson) as unknown;
      collectRecipeNodes(parsed, recipeNodes);
    } catch {
      // Ignore malformed JSON-LD blocks
    }
  }

  const recipes: ImportedRecipeItem[] = [];
  let fallbackImage: string | null = null;

  for (const node of recipeNodes) {
    const name =
      typeof node.name === "string" ? stripTagsToLine(node.name) : "";
    if (!name) {
      continue;
    }

    const rawIngredients = Array.isArray(node.recipeIngredient)
      ? node.recipeIngredient
      : Array.isArray(node.ingredients)
        ? node.ingredients
        : [];

    const ingredients: RecipeIngredient[] = rawIngredients
      .filter((item): item is string => typeof item === "string")
      .map((item) => stripTagsToLine(item))
      .filter((item) => item.length > 0)
      .map((item) => ({ name: item, amount: null }));

    const steps = extractStepsFromInstructions(node.recipeInstructions);

    if (ingredients.length === 0 && steps.length === 0) {
      continue;
    }

    if (!fallbackImage && node.image) {
      fallbackImage = extractImageFromJsonLd(node.image, baseUrl);
    }

    recipes.push({
      name,
      ingredients,
      steps,
    });
  }

  return { recipes, fallbackImage };
}

function extractCleanBodyText(html: string): string {
  const withoutNoise = html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<svg[\s\S]*?<\/svg>/gi, " ")
    .replace(/<iframe[\s\S]*?<\/iframe>/gi, " ")
    .replace(/<nav[\s\S]*?<\/nav>/gi, " ")
    .replace(/<header[\s\S]*?<\/header>/gi, " ")
    .replace(/<footer[\s\S]*?<\/footer>/gi, " ")
    .replace(/<aside[\s\S]*?<\/aside>/gi, " ")
    .replace(/<form[\s\S]*?<\/form>/gi, " ");

  const naverContainerMatch =
    /<div\b[^>]*class\s*=\s*(?:"[^"]*se-main-container[^"]*"|'[^']*se-main-container[^']*')[^>]*>([\s\S]*?)<\/div>\s*<(?:div|section)\b[^>]*class\s*=\s*(?:"[^"]*(?:post_footer|comment|tag|sympathy)[^"]*"|'[^']*(?:post_footer|comment|tag|sympathy)[^']*')/i.exec(
      withoutNoise,
    );
  const articleMatch = /<article\b[^>]*>([\s\S]*?)<\/article>/i.exec(
    withoutNoise,
  );
  const mainMatch = /<main\b[^>]*>([\s\S]*?)<\/main>/i.exec(withoutNoise);
  const bodyMatch = /<body\b[^>]*>([\s\S]*?)<\/body>/i.exec(withoutNoise);

  const candidateHtml =
    naverContainerMatch?.[1] ||
    articleMatch?.[1] ||
    mainMatch?.[1] ||
    bodyMatch?.[1] ||
    withoutNoise;

  return decodeHtmlEntities(
    candidateHtml
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(p|div|li|tr|h[1-6]|section|article)>/gi, "\n")
      .replace(/<[^>]+>/g, " "),
  )
    .replace(/[ \t]+/g, " ")
    .replace(/\n[ \t]+/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export async function readRecipesFromWebPage(
  originalUrl: string,
): Promise<
  | { ok: true; recipes: ImportedRecipeItem[]; thumbnailUrl: string | null }
  | { ok: false; status: number; error: string; suggestPhoto: boolean }
> {
  const safeOriginal = isSafePublicUrl(originalUrl);
  if (!safeOriginal) {
    return {
      ok: false,
      status: 422,
      error: WEB_FETCH_FAILED_ERROR,
      suggestPhoto: true,
    };
  }

  const fetchUrl = rewriteWebFetchUrl(safeOriginal.toString());
  const safeFetchUrl = isSafePublicUrl(fetchUrl);
  if (!safeFetchUrl) {
    return {
      ok: false,
      status: 422,
      error: WEB_FETCH_FAILED_ERROR,
      suggestPhoto: true,
    };
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), WEB_FETCH_TIMEOUT_MS);

  let html: string;
  let finalUrl = safeFetchUrl.toString();

  try {
    const response = await fetch(safeFetchUrl.toString(), {
      signal: controller.signal,
      redirect: "follow",
      headers: {
        "User-Agent":
          "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
        Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "ko-KR,ko;q=0.9,en-US;q=0.8,en;q=0.7",
      },
    });

    if (!response.ok) {
      return {
        ok: false,
        status: 422,
        error: WEB_FETCH_FAILED_ERROR,
        suggestPhoto: true,
      };
    }

    const contentType = response.headers.get("content-type")?.toLowerCase() ?? "";
    if (
      contentType &&
      !contentType.includes("text/html") &&
      !contentType.includes("application/xhtml") &&
      !contentType.includes("text/plain")
    ) {
      return {
        ok: false,
        status: 422,
        error: WEB_FETCH_FAILED_ERROR,
        suggestPhoto: true,
      };
    }

    finalUrl = response.url || finalUrl;
    html = (await response.text()).slice(0, MAX_HTML_CHARS);
  } catch (error) {
    console.error("[/api/import:web] Page fetch failed:", error);
    return {
      ok: false,
      status: 422,
      error: WEB_FETCH_FAILED_ERROR,
      suggestPhoto: true,
    };
  } finally {
    clearTimeout(timeoutId);
  }

  const ogImageUrl = extractOgImage(html, finalUrl);
  const { recipes: jsonLdRecipes, fallbackImage } = extractSchemaOrgRecipes(
    html,
    finalUrl,
  );
  const thumbnailUrl = ogImageUrl ?? fallbackImage;

  if (jsonLdRecipes.length > 0) {
    return {
      ok: true,
      recipes: jsonLdRecipes,
      thumbnailUrl,
    };
  }

  const bodyText = extractCleanBodyText(html);
  if (bodyText.length < 20) {
    return {
      ok: false,
      status: 422,
      error: WEB_EMPTY_RECIPE_ERROR,
      suggestPhoto: true,
    };
  }

  const aiResult = await readRecipesFromText(bodyText, "[/api/import:web]");
  if (!aiResult.ok) {
    return {
      ok: false,
      status: aiResult.status,
      error: aiResult.isEmptyResult ? WEB_EMPTY_RECIPE_ERROR : aiResult.error,
      suggestPhoto: Boolean(aiResult.isEmptyResult),
    };
  }

  return {
    ok: true,
    recipes: aiResult.recipes,
    thumbnailUrl,
  };
}
