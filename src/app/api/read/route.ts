import { NextResponse } from "next/server";
import { ApiError, Type, type Schema } from "@google/genai";
import {
  GEMINI_FALLBACK_MODEL,
  GEMINI_FLASH_MODEL,
  getGeminiClient,
} from "@/lib/gemini";
import { createImportGuard, DAILY_IMPORT_LIMIT_ERROR } from "@/lib/imports";
import {
  extractYouTubeVideoId,
  parseTimestampToSeconds,
  toCanonicalYouTubeUrl,
} from "@/lib/youtube";
import type { ExtractedRecipe, RecipeIngredient } from "@/types/recipe";

export const maxDuration = 60;

const REQUEST_TIMEOUT_MS = 120_000;

const RECIPE_EXTRACTION_PROMPT = `이 영상에서 레시피만 찾아 주세요.
레시피는 재료를 섞거나 조리하는 방법이 있는 것이에요. 예: 소스 조합, 직접 만들어 먹는 메뉴.
주문 방법, 먹는 순서, 매장 이용 팁은 레시피가 아니니 빼 주세요.
레시피마다 영상에 처음 나오는 시간을 분:초로 적어 주세요.
재료 목록에는 소스나 양념 재료뿐 아니라 익히거나 조리하거나 함께 곁들이는 주재료(예: 새우완자, 감자, 당면, 떡 등)도 빠짐없이 모두 포함해 주세요.
재료와 양은 영상에 나온 그대로 적고, 양이 언급되지 않았으면 비워 두세요(null).
영상에 나오지 않은 재료나 양은 지어내지 마세요.`;

const RECIPE_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    recipes: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          name: {
            type: Type.STRING,
          },
          start: {
            type: Type.STRING,
            description: '영상에 레시피가 처음 나오는 시간 ("mm:ss")',
          },
          ingredients: {
            type: Type.ARRAY,
            description:
              "소스나 양념 재료와 함께 익히거나 조리하거나 곁들이는 주재료를 모두 포함한 재료 목록",
            items: {
              type: Type.OBJECT,
              properties: {
                name: {
                  type: Type.STRING,
                },
                amount: {
                  type: Type.STRING,
                  nullable: true,
                },
              },
              required: ["name", "amount"],
            },
          },
          steps: {
            type: Type.ARRAY,
            items: {
              type: Type.STRING,
            },
          },
        },
        required: ["name", "start", "ingredients", "steps"],
      },
    },
  },
  required: ["recipes"],
};

interface RawExtractedIngredient {
  name?: unknown;
  amount?: unknown;
}

interface RawExtractedRecipe {
  name?: unknown;
  start?: unknown;
  ingredients?: unknown;
  steps?: unknown;
}

interface RawGeminiRecipePayload {
  recipes?: unknown;
}

function normalizeIngredients(raw: unknown): RecipeIngredient[] {
  if (!Array.isArray(raw)) {
    return [];
  }

  return raw
    .map((item): RecipeIngredient | null => {
      if (!item || typeof item !== "object") {
        return null;
      }

      const candidate = item as RawExtractedIngredient;
      const name = typeof candidate.name === "string" ? candidate.name.trim() : "";
      if (!name) {
        return null;
      }

      const amount =
        typeof candidate.amount === "string" && candidate.amount.trim().length > 0
          ? candidate.amount.trim()
          : null;

      return { name, amount };
    })
    .filter((item): item is RecipeIngredient => item !== null);
}

function normalizeSteps(raw: unknown): string[] {
  if (!Array.isArray(raw)) {
    return [];
  }

  return raw
    .filter((step): step is string => typeof step === "string")
    .map((step) => step.trim())
    .filter((step) => step.length > 0);
}

function normalizeRecipes(raw: unknown): ExtractedRecipe[] {
  if (!Array.isArray(raw)) {
    return [];
  }

  return raw
    .map((item): ExtractedRecipe | null => {
      if (!item || typeof item !== "object") {
        return null;
      }

      const candidate = item as RawExtractedRecipe;
      const name = typeof candidate.name === "string" ? candidate.name.trim() : "";
      if (!name) {
        return null;
      }

      const start =
        typeof candidate.start === "string" ? candidate.start.trim() : "";

      return {
        name,
        start,
        start_seconds: parseTimestampToSeconds(start),
        ingredients: normalizeIngredients(candidate.ingredients),
        steps: normalizeSteps(candidate.steps),
      };
    })
    .filter((item): item is ExtractedRecipe => item !== null);
}

function isTransientOverloadError(error: unknown): boolean {
  if (!(error instanceof ApiError)) {
    return false;
  }

  const lowerMessage = error.message.toLowerCase();
  return (
    error.status === 503 ||
    lowerMessage.includes("high demand") ||
    lowerMessage.includes("overloaded") ||
    lowerMessage.includes("service unavailable")
  );
}

function mapErrorToKoreanResponse(error: unknown): {
  status: number;
  message: string;
} {
  if (error instanceof Error && error.name === "AbortError") {
    return {
      status: 504,
      message: "영상을 분석하는 데 시간이 너무 오래 걸렸어요. 잠시 후 다시 시도해 주세요.",
    };
  }

  if (
    error instanceof Error &&
    error.message.includes("GEMINI_API_KEY")
  ) {
    return {
      status: 500,
      message: "서버에 Gemini API 키가 설정되어 있지 않아요.",
    };
  }

  if (error instanceof ApiError) {
    const lowerMessage = error.message.toLowerCase();

    if (
      error.status === 504 ||
      lowerMessage.includes("deadline") ||
      lowerMessage.includes("timeout") ||
      lowerMessage.includes("timed out")
    ) {
      return {
        status: 504,
        message: "영상을 분석하는 데 시간이 너무 오래 걸렸어요. 잠시 후 다시 시도해 주세요.",
      };
    }

    if (
      error.status === 401 ||
      lowerMessage.includes("api key") ||
      lowerMessage.includes("api_key_invalid")
    ) {
      return {
        status: 500,
        message: "Gemini API 키가 올바르지 않아요. 환경 변수를 확인해 주세요.",
      };
    }

    if (error.status === 429 || lowerMessage.includes("resource_exhausted")) {
      return {
        status: 429,
        message: "요청이 너무 많아요. 잠시 후 다시 시도해 주세요.",
      };
    }

    if (
      error.status === 503 ||
      lowerMessage.includes("high demand") ||
      lowerMessage.includes("overloaded") ||
      lowerMessage.includes("service unavailable")
    ) {
      return {
        status: 503,
        message:
          "지금 Gemini 서버에 요청이 몰려 잠시 처리할 수 없어요. 잠시 후 다시 시도해 주세요.",
      };
    }

    if (
      error.status === 400 ||
      error.status === 403 ||
      error.status === 404 ||
      lowerMessage.includes("private") ||
      lowerMessage.includes("not found") ||
      lowerMessage.includes("permission") ||
      lowerMessage.includes("cannot access") ||
      lowerMessage.includes("inaccessible") ||
      lowerMessage.includes("video unavailable")
    ) {
      return {
        status: 400,
        message:
          "비공개이거나 접근할 수 없는 유튜브 영상이에요. 공개 영상 링크인지 확인해 주세요.",
      };
    }
  }

  if (error instanceof Error) {
    const lowerMessage = error.message.toLowerCase();
    if (lowerMessage.includes("timeout") || lowerMessage.includes("timed out")) {
      return {
        status: 504,
        message: "영상을 분석하는 데 시간이 너무 오래 걸렸어요. 잠시 후 다시 시도해 주세요.",
      };
    }
  }

  return {
    status: 500,
    message: "영상을 분석하는 중 문제가 생겼어요. 잠시 후 다시 시도해 주세요.",
  };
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

  const controller = new AbortController();
  const timeoutId = setTimeout(() => {
    controller.abort();
  }, REQUEST_TIMEOUT_MS);

  try {
    const ai = getGeminiClient();

    const baseRequestBody = {
      contents: [
        {
          fileData: {
            fileUri: canonicalUrl,
          },
        },
        {
          text: RECIPE_EXTRACTION_PROMPT,
        },
      ],
      config: {
        responseMimeType: "application/json",
        responseSchema: RECIPE_RESPONSE_SCHEMA,
        httpOptions: {
          timeout: REQUEST_TIMEOUT_MS,
        },
      },
    };

    const modelsToTry = Array.from(
      new Set([GEMINI_FLASH_MODEL, GEMINI_FALLBACK_MODEL].filter(Boolean)),
    );

    let response;
    let lastError: unknown;

    for (let index = 0; index < modelsToTry.length; index += 1) {
      const model = modelsToTry[index];
      const geminiRequestBody = {
        model,
        ...baseRequestBody,
      };

      console.log(
        "[/api/read] Gemini request body:\n" +
          JSON.stringify(geminiRequestBody, null, 2),
      );

      try {
        response = await ai.models.generateContent({
          ...geminiRequestBody,
          config: {
            ...geminiRequestBody.config,
            abortSignal: controller.signal,
          },
        });
        lastError = undefined;
        break;
      } catch (attemptError) {
        lastError = attemptError;
        const hasNextModel = index < modelsToTry.length - 1;
        if (hasNextModel && isTransientOverloadError(attemptError)) {
          console.warn(
            `[/api/read] ${model} returned 503 overload; retrying with ${modelsToTry[index + 1]}`,
          );
          continue;
        }
        throw attemptError;
      }
    }

    if (!response) {
      throw lastError ?? new Error("Gemini returned no response.");
    }

    const responseText = response.text?.trim();
    if (!responseText) {
      await importGuard.record({
        source: "youtube",
        input: canonicalUrl,
        recipeCount: 0,
        ok: false,
      });
      return NextResponse.json(
        { error: "이 영상에서 레시피를 찾지 못했어요" },
        { status: 422 },
      );
    }

    let parsedPayload: RawGeminiRecipePayload;
    try {
      parsedPayload = JSON.parse(responseText) as RawGeminiRecipePayload;
    } catch (parseError) {
      console.error("[/api/read] Failed to parse Gemini JSON response:", {
        model: GEMINI_FLASH_MODEL,
        videoUrl: canonicalUrl,
        message:
          parseError instanceof Error ? parseError.message : String(parseError),
        responseText,
      });
      await importGuard.record({
        source: "youtube",
        input: canonicalUrl,
        recipeCount: 0,
        ok: false,
      });
      return NextResponse.json(
        { error: "레시피 분석 결과를 해석하지 못했어요. 다시 시도해 주세요." },
        { status: 502 },
      );
    }

    const recipes = normalizeRecipes(parsedPayload.recipes);
    if (recipes.length === 0) {
      await importGuard.record({
        source: "youtube",
        input: canonicalUrl,
        recipeCount: 0,
        ok: false,
      });
      return NextResponse.json(
        { error: "이 영상에서 레시피를 찾지 못했어요" },
        { status: 422 },
      );
    }

    await importGuard.record({
      source: "youtube",
      input: canonicalUrl,
      recipeCount: recipes.length,
      ok: true,
    });

    return NextResponse.json({
      video_id: videoId,
      video_url: canonicalUrl,
      recipes,
    });
  } catch (error) {
    const errorStatus =
      error instanceof ApiError
        ? error.status
        : error && typeof error === "object" && "status" in error
          ? (error as { status?: unknown }).status
          : undefined;
    const errorMessage = error instanceof Error ? error.message : String(error);

    console.error("[/api/read] Gemini raw error status:", errorStatus);
    console.error("[/api/read] Gemini raw error message:", errorMessage);
    console.error("[/api/read] Gemini raw error object:", error);

    await importGuard.record({
      source: "youtube",
      input: canonicalUrl,
      recipeCount: 0,
      ok: false,
    });

    const { status, message } = mapErrorToKoreanResponse(error);
    return NextResponse.json({ error: message }, { status });
  } finally {
    clearTimeout(timeoutId);
  }
}
