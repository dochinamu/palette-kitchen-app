import { ApiError, Type, type Schema } from "@google/genai";
import {
  GEMINI_FALLBACK_MODEL,
  GEMINI_FLASH_MODEL,
  getGeminiClient,
} from "@/lib/gemini";
import {
  GEMINI_REQUEST_TIMEOUT_MS,
  isTransientOverloadError,
} from "@/lib/youtube-read";
import {
  COURSE_MENU_LEVELS,
  isCourseMenuLevel,
  type CourseMenuLevel,
  type RecipeIngredient,
} from "@/types/recipe";

export interface CourseMenuCandidate {
  level: CourseMenuLevel;
  name: string;
  reused_ingredients: string[];
  extra_ingredients: string[];
}

// 12/12: 다음 끼니를 바꾸는 정도별로 세 칸(거의 그대로 / 살짝 다르게 / 완전 새롭게)에 나눠 고른다.
// 사람마다 원하는 변화의 폭이 다르다고 보고, 어느 칸을 많이 고르는지 본다.
export const COURSE_MENUS_PROMPT = `아래는 혼자 사는 사람이 해 먹으려는 첫 끼 레시피와 재료예요. 이 사람은 퇴근하고 요리하고 치울 힘이 별로 없고, 같은 재료로 다른 메뉴를 떠올리기 어려워해요. 첫 끼를 만들고 남는 것으로 이어서 해 먹을 다음 끼니 메뉴를, 첫 끼에서 바꾸는 정도에 따라 세 칸으로 나눠 칸마다 2개씩, 모두 6개 골라 주세요. level에 칸을 적어 주세요.
- same(거의 그대로): 첫 끼로 만든 음식이 남았을 때, 거기에 김치, 계란, 치즈, 라면 사리, 밥 같은 재료 하나만 더해서 데우거나 볶아 먹는 메뉴예요(예: 김치찌개 다음에 김치찌개 볶음밥). 새로 장 볼 재료가 없어야 해요.
- slight(살짝 다르게): 첫 끼의 주재료를 그대로 쓰되 조리법만 바꾼 메뉴예요. 팬이나 냄비 하나로 15분 안에 만들 수 있어야 해요.
- new(완전 새롭게): 첫 끼의 주재료로 맛의 방향이 확 다른 메뉴예요(예: 한식이었다면 양식이나 중식). 30분 안에 만들 수 있어야 해요.
조건 1. slight와 new는 첫 끼와 조리법이나 맛의 결이 달라야 해요. 첫 끼가 국물 요리면 또 국물 요리를 고르지 마세요.
조건 2. 첫 끼의 주재료를 꼭 다시 써야 해요. 주재료는 메뉴 이름에 들어 있거나 그 요리의 중심이 되는, 따로 사야 하는 재료예요(닭가슴살 덮밥이면 닭가슴살, 두부찌개면 두부). 대파, 양파, 마늘, 계란처럼 곁들인 재료만 겹치는 메뉴는 고르지 마세요. 주재료를 포함해 첫 끼 재료 중 2개 이상을 다시 써야 하고, 기본 양념은 세지 않아요. reused_ingredients에는 주재료를 맨 앞에 적어 주세요.
조건 3. 새로 사야 하는 재료는 same은 0개, slight와 new는 2개 이하예요. 소금, 설탕, 간장, 식용유, 참기름, 후추, 고춧가루, 다진 마늘, 밥, 김치, 계란은 새 재료로 세지 않아요.
조건 4. 한국 유튜브에서 레시피 영상을 쉽게 찾을 수 있는 흔한 가정식 메뉴여야 해요. 메뉴 이름은 검색어로 쓸 수 있게 짧고 흔한 이름으로 적어 주세요.
조건 5. 6개는 서로 다른 메뉴여야 해요.
나오지 않은 재료를 첫 끼 재료처럼 적지 마세요.`;

const COURSE_MENUS_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    menus: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          level: {
            type: Type.STRING,
            enum: ["same", "slight", "new"],
          },
          name: {
            type: Type.STRING,
          },
          reused_ingredients: {
            type: Type.ARRAY,
            items: {
              type: Type.STRING,
            },
          },
          extra_ingredients: {
            type: Type.ARRAY,
            items: {
              type: Type.STRING,
            },
          },
        },
        required: ["level", "name", "reused_ingredients", "extra_ingredients"],
      },
    },
  },
  required: ["menus"],
};

interface RawCourseMenuCandidate {
  level?: unknown;
  name?: unknown;
  reused_ingredients?: unknown;
  extra_ingredients?: unknown;
}

interface RawGeminiCoursePayload {
  menus?: unknown;
}

function normalizeIngredientNameList(raw: unknown): string[] {
  if (!Array.isArray(raw)) {
    return [];
  }

  const seen = new Set<string>();
  const result: string[] = [];

  for (const item of raw) {
    if (typeof item !== "string") {
      continue;
    }
    const trimmed = item.trim();
    if (!trimmed || seen.has(trimmed)) {
      continue;
    }
    seen.add(trimmed);
    result.push(trimmed);
  }

  return result;
}

const MAX_MENUS_PER_LEVEL = 2;

/** 칸마다 2개까지, same, slight, new 순서로 정리한다. 칸이 없거나 이름이 겹치면 뺀다. */
function normalizeCourseMenus(raw: unknown): CourseMenuCandidate[] {
  if (!Array.isArray(raw)) {
    return [];
  }

  const seenNames = new Set<string>();
  const byLevel = new Map<CourseMenuLevel, CourseMenuCandidate[]>(
    COURSE_MENU_LEVELS.map((level) => [level, []]),
  );

  for (const item of raw) {
    if (!item || typeof item !== "object") {
      continue;
    }

    const candidate = item as RawCourseMenuCandidate;
    if (!isCourseMenuLevel(candidate.level)) {
      continue;
    }
    const name = typeof candidate.name === "string" ? candidate.name.trim() : "";
    if (!name) {
      continue;
    }

    const normalizedKey = name.replace(/\s+/g, "").toLowerCase();
    if (seenNames.has(normalizedKey)) {
      continue;
    }

    const list = byLevel.get(candidate.level)!;
    if (list.length >= MAX_MENUS_PER_LEVEL) {
      continue;
    }
    seenNames.add(normalizedKey);

    list.push({
      level: candidate.level,
      name,
      reused_ingredients: normalizeIngredientNameList(
        candidate.reused_ingredients,
      ),
      extra_ingredients: normalizeIngredientNameList(
        candidate.extra_ingredients,
      ),
    });
  }

  return COURSE_MENU_LEVELS.flatMap((level) => byLevel.get(level) ?? []);
}

function formatIngredientsForPrompt(ingredients: RecipeIngredient[]): string {
  return ingredients
    .map((item) => {
      const name = item.name.trim();
      const amount = item.amount?.trim();
      return amount ? `- ${name} (${amount})` : `- ${name}`;
    })
    .join("\n");
}

function mapCourseErrorToKorean(error: unknown): {
  status: number;
  message: string;
} {
  if (error instanceof Error && error.name === "AbortError") {
    return {
      status: 504,
      message:
        "다음 끼니 메뉴를 찾는 데 시간이 너무 오래 걸렸어요. 잠시 후 다시 시도해 주세요.",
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
        message:
          "다음 끼니 메뉴를 찾는 데 시간이 너무 오래 걸렸어요. 잠시 후 다시 시도해 주세요.",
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
    message: "다음 끼니 메뉴를 찾는 중 문제가 생겼어요. 잠시 후 다시 시도해 주세요.",
  };
}

export async function suggestCourseMenus(params: {
  name: string;
  ingredients: RecipeIngredient[];
  logPrefix?: string;
}): Promise<
  | { ok: true; menus: CourseMenuCandidate[] }
  | { ok: false; status: number; error: string }
> {
  const logPrefix = params.logPrefix ?? "[course-menus]";
  const recipeName = params.name.trim();
  const validIngredients = params.ingredients.filter(
    (item) => item.name.trim().length > 0,
  );

  if (!recipeName || validIngredients.length === 0) {
    return {
      ok: false,
      status: 400,
      error: "다음 끼니 메뉴를 찾지 못했어요",
    };
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => {
    controller.abort();
  }, GEMINI_REQUEST_TIMEOUT_MS);

  try {
    const ai = getGeminiClient();

    const promptInput = [
      COURSE_MENUS_PROMPT,
      "",
      `첫 끼 레시피 이름: ${recipeName}`,
      "재료:",
      formatIngredientsForPrompt(validIngredients),
    ].join("\n");

    const baseRequestBody = {
      contents: [
        {
          text: promptInput,
        },
      ],
      config: {
        responseMimeType: "application/json",
        responseSchema: COURSE_MENUS_SCHEMA,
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
        error: "다음 끼니 메뉴를 찾지 못했어요",
      };
    }

    let parsedPayload: RawGeminiCoursePayload;
    try {
      parsedPayload = JSON.parse(responseText) as RawGeminiCoursePayload;
    } catch (parseError) {
      console.error(`${logPrefix} Failed to parse Gemini JSON response:`, {
        message:
          parseError instanceof Error ? parseError.message : String(parseError),
        responseText,
      });
      return {
        ok: false,
        status: 502,
        error: "다음 끼니 메뉴를 찾지 못했어요",
      };
    }

    const menus = normalizeCourseMenus(parsedPayload.menus);
    if (menus.length === 0) {
      return {
        ok: false,
        status: 422,
        error: "다음 끼니 메뉴를 찾지 못했어요",
      };
    }

    return { ok: true, menus };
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

    const { status, message } = mapCourseErrorToKorean(error);
    return { ok: false, status, error: message };
  } finally {
    clearTimeout(timeoutId);
  }
}
