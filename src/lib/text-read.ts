import { ApiError, Type, type Schema } from "@google/genai";
import {
  GEMINI_FALLBACK_MODEL,
  GEMINI_FLASH_MODEL,
  getGeminiClient,
} from "@/lib/gemini";
import {
  GEMINI_REQUEST_TIMEOUT_MS,
  isTransientOverloadError,
  normalizeExtractedIngredients,
  normalizeExtractedSteps,
} from "@/lib/youtube-read";
import type { ImportedRecipeItem } from "@/types/recipe";

const MAX_TEXT_CHARS = 30_000;

export const TEXT_RECIPE_PROMPT = `이 글에서 레시피만 찾아 주세요.
레시피는 재료를 섞거나 조리하는 방법이 있는 것이에요. 예: 소스 조합, 직접 만들어 먹는 메뉴.
주문 방법, 먹는 순서, 매장 이용 팁은 레시피가 아니니 빼 주세요.
재료 목록에는 소스나 양념 재료뿐 아니라 익히거나 조리하거나 함께 곁들이는 주재료(예: 새우완자, 감자, 당면, 떡 등)도 빠짐없이 모두 포함해 주세요.
재료와 양은 글에 나온 그대로 적고, 양이 언급되지 않았으면 비워 두세요(null).
글에 나오지 않은 재료나 양은 지어내지 마세요.`;

export const TEXT_RECIPE_SCHEMA: Schema = {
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
        required: ["name", "ingredients", "steps"],
      },
    },
  },
  required: ["recipes"],
};

interface RawTextRecipe {
  name?: unknown;
  ingredients?: unknown;
  steps?: unknown;
}

interface RawGeminiTextRecipePayload {
  recipes?: unknown;
}

export function normalizeTextRecipes(raw: unknown): ImportedRecipeItem[] {
  if (!Array.isArray(raw)) {
    return [];
  }

  return raw
    .map((item): ImportedRecipeItem | null => {
      if (!item || typeof item !== "object") {
        return null;
      }

      const candidate = item as RawTextRecipe;
      const name = typeof candidate.name === "string" ? candidate.name.trim() : "";
      if (!name) {
        return null;
      }

      return {
        name,
        ingredients: normalizeExtractedIngredients(candidate.ingredients),
        steps: normalizeExtractedSteps(candidate.steps),
      };
    })
    .filter((item): item is ImportedRecipeItem => item !== null);
}

function mapTextErrorToKorean(error: unknown): {
  status: number;
  message: string;
} {
  if (error instanceof Error && error.name === "AbortError") {
    return {
      status: 504,
      message: "글을 분석하는 데 시간이 너무 오래 걸렸어요. 잠시 후 다시 시도해 주세요.",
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
        message: "글을 분석하는 데 시간이 너무 오래 걸렸어요. 잠시 후 다시 시도해 주세요.",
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
  }

  return {
    status: 500,
    message: "글을 분석하는 중 문제가 생겼어요. 잠시 후 다시 시도해 주세요.",
  };
}

export async function readRecipesFromText(
  rawText: string,
  logPrefix: string,
): Promise<
  | { ok: true; recipes: ImportedRecipeItem[] }
  | { ok: false; status: number; error: string; isEmptyResult?: boolean }
> {
  const cleanedText = rawText.trim().slice(0, MAX_TEXT_CHARS);
  if (!cleanedText) {
    return {
      ok: false,
      status: 422,
      error: "이 글에서 레시피를 찾지 못했어요",
      isEmptyResult: true,
    };
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => {
    controller.abort();
  }, GEMINI_REQUEST_TIMEOUT_MS);

  try {
    const ai = getGeminiClient();

    const baseRequestBody = {
      contents: [
        {
          text: `${TEXT_RECIPE_PROMPT}\n\n---\n${cleanedText}`,
        },
      ],
      config: {
        responseMimeType: "application/json",
        responseSchema: TEXT_RECIPE_SCHEMA,
        httpOptions: {
          timeout: GEMINI_REQUEST_TIMEOUT_MS,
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

      try {
        response = await ai.models.generateContent({
          model,
          ...baseRequestBody,
          config: {
            ...baseRequestBody.config,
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
        error: "이 글에서 레시피를 찾지 못했어요",
        isEmptyResult: true,
      };
    }

    let parsedPayload: RawGeminiTextRecipePayload;
    try {
      parsedPayload = JSON.parse(responseText) as RawGeminiTextRecipePayload;
    } catch (parseError) {
      console.error(`${logPrefix} Failed to parse Gemini JSON response:`, {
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

    const recipes = normalizeTextRecipes(parsedPayload.recipes);
    if (recipes.length === 0) {
      return {
        ok: false,
        status: 422,
        error: "이 글에서 레시피를 찾지 못했어요",
        isEmptyResult: true,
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

    const { status, message } = mapTextErrorToKorean(error);
    return { ok: false, status, error: message };
  } finally {
    clearTimeout(timeoutId);
  }
}
