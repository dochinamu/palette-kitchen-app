import { ApiError, Type, type Schema } from "@google/genai";
import {
  GEMINI_FALLBACK_MODEL,
  GEMINI_FLASH_MODEL,
  getGeminiClient,
} from "@/lib/gemini";
import { getCachedRecipes, saveCachedRecipes } from "@/lib/read-cache";
import { extractYouTubeVideoId, parseTimestampToSeconds } from "@/lib/youtube";
import type { ExtractedRecipe, RecipeIngredient } from "@/types/recipe";

export const GEMINI_REQUEST_TIMEOUT_MS = 120_000;

export const YOUTUBE_RECIPE_PROMPT = `이 영상에서 레시피만 찾아 주세요.
레시피는 재료를 섞거나 조리하는 방법이 있는 것이에요. 예: 소스 조합, 직접 만들어 먹는 메뉴.
주문 방법, 먹는 순서, 매장 이용 팁은 레시피가 아니니 빼 주세요.
레시피마다 영상에 처음 나오는 시간을 분:초로 적어 주세요.
재료 목록에는 소스나 양념 재료뿐 아니라 익히거나 조리하거나 함께 곁들이는 주재료(예: 새우완자, 감자, 당면, 떡 등)도 빠짐없이 모두 포함해 주세요.
재료와 양은 영상에 나온 그대로 적고, 양이 언급되지 않았으면 비워 두세요(null).
영상에 나오지 않은 재료나 양은 지어내지 마세요.`;

export const YOUTUBE_RECIPE_SCHEMA: Schema = {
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

export function normalizeExtractedIngredients(raw: unknown): RecipeIngredient[] {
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

export function normalizeExtractedSteps(raw: unknown): string[] {
  if (!Array.isArray(raw)) {
    return [];
  }

  return raw
    .filter((step): step is string => typeof step === "string")
    .map((step) => step.trim())
    .filter((step) => step.length > 0);
}

export function normalizeYouTubeRecipes(raw: unknown): ExtractedRecipe[] {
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
        ingredients: normalizeExtractedIngredients(candidate.ingredients),
        steps: normalizeExtractedSteps(candidate.steps),
      };
    })
    .filter((item): item is ExtractedRecipe => item !== null);
}

export function isTransientOverloadError(error: unknown): boolean {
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

export function mapYouTubeErrorToKorean(error: unknown): {
  status: number;
  message: string;
} {
  if (error instanceof Error && error.name === "AbortError") {
    return {
      status: 504,
      message: "영상을 분석하는 데 시간이 너무 오래 걸렸어요. 잠시 후 다시 시도해 주세요.",
    };
  }

  if (error instanceof Error && error.message.includes("GEMINI_API_KEY")) {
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

    if (isTransientOverloadError(error)) {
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

/**
 * 영상에서 레시피를 읽는다. 다른 사람이 이미 읽은 영상이면 Gemini를 부르지 않고 저장해 둔 결과를 돌려준다.
 * 새로 읽어서 성공하면 그 결과를 캐시에 남긴다.
 */
export async function readYouTubeRecipes(
  canonicalUrl: string,
  logPrefix: string,
): Promise<
  | { ok: true; recipes: ExtractedRecipe[]; cached: boolean }
  | { ok: false; status: number; error: string }
> {
  const videoId = extractYouTubeVideoId(canonicalUrl);
  if (videoId) {
    const cachedRecipes = await getCachedRecipes(videoId);
    if (cachedRecipes) {
      console.log(`${logPrefix} Read cache hit: ${videoId}`);
      return { ok: true, recipes: cachedRecipes, cached: true };
    }
  }

  const result = await readYouTubeRecipesWithGemini(canonicalUrl, logPrefix);
  if (result.ok && videoId) {
    await saveCachedRecipes(videoId, result.recipes);
  }
  return result.ok ? { ...result, cached: false } : result;
}

async function readYouTubeRecipesWithGemini(
  canonicalUrl: string,
  logPrefix: string,
): Promise<
  | { ok: true; recipes: ExtractedRecipe[] }
  | { ok: false; status: number; error: string }
> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => {
    controller.abort();
  }, GEMINI_REQUEST_TIMEOUT_MS);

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
          text: YOUTUBE_RECIPE_PROMPT,
        },
      ],
      config: {
        responseMimeType: "application/json",
        responseSchema: YOUTUBE_RECIPE_SCHEMA,
        httpOptions: {
          timeout: GEMINI_REQUEST_TIMEOUT_MS,
        },
      },
    };

    // 두 모델이 다 503(과부하)이면 2초 쉬고 한 바퀴 더 돈다(12/8, 로컬에서 두 모델 모두 과부하를 봄).
    const uniqueModels = Array.from(
      new Set([GEMINI_FLASH_MODEL, GEMINI_FALLBACK_MODEL].filter(Boolean)),
    );
    const modelsToTry = [...uniqueModels, ...uniqueModels];

    let response;
    let lastError: unknown;

    for (let index = 0; index < modelsToTry.length; index += 1) {
      const model = modelsToTry[index];
      if (index === uniqueModels.length) {
        await new Promise((resolve) => setTimeout(resolve, 2000));
      }
      const geminiRequestBody = {
        model,
        ...baseRequestBody,
      };

      console.log(
        `${logPrefix} Gemini request body:\n` +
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
            `${logPrefix} ${model} returned 503 overload; retrying with ${modelsToTry[index + 1]}`,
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
      return {
        ok: false,
        status: 422,
        error: "이 영상에서 레시피를 찾지 못했어요",
      };
    }

    let parsedPayload: RawGeminiRecipePayload;
    try {
      parsedPayload = JSON.parse(responseText) as RawGeminiRecipePayload;
    } catch (parseError) {
      console.error(`${logPrefix} Failed to parse Gemini JSON response:`, {
        model: GEMINI_FLASH_MODEL,
        videoUrl: canonicalUrl,
        message:
          parseError instanceof Error ? parseError.message : String(parseError),
        responseText,
      });
      return {
        ok: false,
        status: 502,
        error: "레시피 분석 결과를 해석하지 못했어요. 다시 시도해 주세요.",
      };
    }

    const recipes = normalizeYouTubeRecipes(parsedPayload.recipes);
    if (recipes.length === 0) {
      return {
        ok: false,
        status: 422,
        error: "이 영상에서 레시피를 찾지 못했어요",
      };
    }

    return { ok: true, recipes };
  } catch (error) {
    const errorStatus =
      error instanceof ApiError
        ? error.status
        : error && typeof error === "object" && "status" in error
          ? (error as { status?: unknown }).status
          : undefined;
    const errorMessage = error instanceof Error ? error.message : String(error);

    console.error(`${logPrefix} Gemini raw error status:`, errorStatus);
    console.error(`${logPrefix} Gemini raw error message:`, errorMessage);
    console.error(`${logPrefix} Gemini raw error object:`, error);

    const { status, message } = mapYouTubeErrorToKorean(error);
    return { ok: false, status, error: message };
  } finally {
    clearTimeout(timeoutId);
  }
}
