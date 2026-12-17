"use client";

import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { fredoka } from "@/app/fonts";
import { track } from "@/lib/track";
import { RemainingImportsBadge } from "@/components/RemainingImportsBadge";
import { AccountButton } from "@/components/AccountButton";
import { AccountSheet } from "@/components/AccountSheet";
import { useAuth } from "@/components/AnonymousAuthProvider";
import { useImportJobs } from "@/components/ImportJobsProvider";
import { parseOAuthErrorFromUrl } from "@/lib/oauth-error";
import { createPlaceWish, createQuickWish, fetchUserRecipes } from "@/lib/recipes";
import { navigateBackOrFallback } from "@/lib/navigation-history";
import { openRecipe } from "@/lib/open-recipe";
import { getSupabaseAccessToken } from "@/lib/supabase";
import { extractYouTubeVideoId } from "@/lib/youtube";
import type { CourseVideo, Recipe } from "@/types/recipe";

const MAX_MENU_LENGTH = 30;
// 처음 온 사람은 "뭐 먹고 싶었어요?"에 답하지 못한다. 대신 사진을 보면 "아 이거" 하고 알아본다(12/18).
// 시켜 먹거나 가서 먹을 것을 앞에, 해 먹을 것을 뒤에 섞었다. 사진은 public/wish-picks.
type WishPick = { key: string; label: string; kind: "food" | "place" };
const WISH_PICKS: WishPick[] = [
  { key: "mala", label: "마라탕", kind: "food" },
  { key: "hdl", label: "하이디라오", kind: "place" },
  { key: "yeop", label: "로제 떡볶이", kind: "food" },
  { key: "gop", label: "곱창", kind: "food" },
  { key: "sushi", label: "초밥 오마카세", kind: "food" },
  { key: "jeyuk", label: "제육볶음", kind: "food" },
  { key: "kimchi", label: "김치찌개", kind: "food" },
  { key: "curry", label: "카레", kind: "food" },
  { key: "chick", label: "닭가슴살 덮밥", kind: "food" },
];
// 뭘 먹을지 바로 안 떠오르는 사람을 위한 예시. 재료를 묶음으로 사게 되는 메뉴라 이어 먹기의 첫 끼로 맞는다.
type ExamplePick = { label: string; thumbnailUrl: string };
const ytThumb = (videoId: string) => `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
// 사진은 그 이름으로 앱이 실제로 찾아 담았던 영상(12/3 menu_video_cache와 담긴 레시피에서 가져옴).
const EXAMPLE_MENUS: ExamplePick[] = [
  { label: "김치찌개", thumbnailUrl: ytThumb("hUIVgRqJ8OY") },
  { label: "제육볶음", thumbnailUrl: ytThumb("BvCIawI0yLY") },
  { label: "카레", thumbnailUrl: ytThumb("DaJSUDxzjTg") },
  // 다이어트 쪽 예시. 12/3 주재료 지시를 넣은 뒤 다음 끼니가 닭가슴살 볶음밥, 카레, 샐러드로 이어지는 걸 확인함.
  { label: "닭가슴살 덮밥", thumbnailUrl: ytThumb("kjscvQb8a5M") },
];
// 사 둔 재료로 들어온 사람을 위한 예시. 12/3 앱에 재료 한 단어씩 넣어 보고, 코스가 그 재료로 이어지는 것만 골랐다(우유는 다른 재료로 새서 뺐다).
const EXAMPLE_INGREDIENTS: ExamplePick[] = [
  { label: "양배추", thumbnailUrl: ytThumb("x3sDN1EAjnc") },
  { label: "계란", thumbnailUrl: ytThumb("A4anjbzpUmI") },
  { label: "두부", thumbnailUrl: ytThumb("2KoUycJinko") },
];

type EntryMode = "pick" | "menu" | "ingredient" | "example";

const ENTRY_CHOICES: { mode: Exclude<EntryMode, "pick">; label: string }[] = [
  { mode: "menu", label: "먹고 싶은 메뉴가 있어요" },
  { mode: "ingredient", label: "사 둔 재료가 있어요" },
  { mode: "example", label: "예시부터 볼래요" },
];

type ExampleCourse = {
  ingredient: string;
  /** "OO로 시작하기"는 검색하지 않고 이 영상을 바로 읽는다. 이미 읽은 영상이라 공용 캐시를 타서 Gemini를 부르지 않는다. */
  firstVideoId: string;
  meals: { name: string; thumbnailUrl: string; shared: string[] | null }[];
};
// 보기만 하는 예시라 담기 횟수를 쓰지 않는다.
const EXAMPLE_COURSES = {
  // 12/3 앱에 "양배추"를 넣어 실제로 나온 코스(참치마요덮밥은 양배추를 안 써서 뺐다).
  cabbage: {
    ingredient: "양배추",
    firstVideoId: "x3sDN1EAjnc",
    meals: [
      { name: "성시경 양배추볶음", thumbnailUrl: ytThumb("x3sDN1EAjnc"), shared: null },
      { name: "양배추계란덮밥", thumbnailUrl: ytThumb("iKGeESYycHU"), shared: ["양배추", "간장"] },
      { name: "양배추라면", thumbnailUrl: ytThumb("hEw26-JEhcg"), shared: ["양배추", "청양고추"] },
    ],
  },
  // 12/3 앱에 "두부"를 넣어 실제로 나온 코스(recipes 2a35f162, 양파볶음은 두부를 안 써서 뺐다). 12/8 광고 링크(?start=tofu)로 온 사람에게 바로 보여 준다.
  tofu: {
    ingredient: "두부",
    firstVideoId: "2KoUycJinko",
    meals: [
      { name: "두부찌개", thumbnailUrl: ytThumb("2KoUycJinko"), shared: null },
      { name: "두부구이", thumbnailUrl: ytThumb("c-vKZQytnrU"), shared: ["두부", "대파"] },
      { name: "간장두부조림", thumbnailUrl: ytThumb("1XOxpz9nl0k"), shared: ["두부", "대파"] },
    ],
  },
} satisfies Record<string, ExampleCourse>;
type ExampleCourseKey = keyof typeof EXAMPLE_COURSES;
const DEFAULT_EXAMPLE_COURSE: ExampleCourseKey = "cabbage";

function isExampleCourseKey(value: string | null): value is ExampleCourseKey {
  return value !== null && Object.prototype.hasOwnProperty.call(EXAMPLE_COURSES, value);
}

function looksLikeLink(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed || /\s/.test(trimmed)) {
    return false;
  }
  return (
    /^https?:\/\//i.test(trimmed) ||
    /^(www\.|m\.)?(youtube\.com|youtu\.be|instagram\.com|tiktok\.com|vm\.tiktok\.com|vt\.tiktok\.com)\//i.test(
      trimmed,
    )
  );
}

// 여러 줄이거나 메뉴 이름보다 길면 레시피 글로 보고 그대로 읽는다(인스타 본문, 댓글 레시피 등).
function looksLikeRecipeText(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed || looksLikeLink(trimmed)) {
    return false;
  }
  return /\n/.test(trimmed) || trimmed.length > MAX_MENU_LENGTH;
}

export function TonightFunnel({
  showBack = false,
  variant = "page",
  onClose,
  initialText = "",
  autoStart = false,
}: {
  showBack?: boolean;
  /** sheet: 내 코스의 + 버튼에서 아래에서 올라오는 창 */
  variant?: "page" | "sheet";
  onClose?: () => void;
  /** 전체에서 검색했는데 없을 때, 그 검색어로 바로 영상을 찾아 담는다. */
  initialText?: string;
  autoStart?: boolean;
}) {
  const isSheet = variant === "sheet";
  const router = useRouter();
  const { user, isReady } = useAuth();
  const userId = user?.id ?? null;
  const { startImportInputJob, openActiveImportModal, recipesRevision } =
    useImportJobs();
  const [savedRecipes, setSavedRecipes] = useState<Recipe[]>([]);

  const [inputText, setInputText] = useState(initialText);
  // 처음 온 사람은 세 가지 중 하나를 먼저 고른다. 검색어를 들고 열린 창은 바로 메뉴 입력으로.
  // 12/18부터 첫 화면은 세 갈래를 묻지 않고, 먹고 싶은 것 하나를 담는 칸으로 바로 시작한다.
  const [mode, setMode] = useState<EntryMode>("menu");
  // 음식이면 레시피 영상을 찾아 읽고, 가게면 이름만 담는다(담기 횟수를 쓰지 않는다).
  const [wishKind, setWishKind] = useState<"food" | "place">("food");
  const [exampleKey, setExampleKey] = useState<ExampleCourseKey>(DEFAULT_EXAMPLE_COURSE);
  // 예시 코스에 어떻게 왔는지. ad: 광고 링크(?start=)로 바로, pick: 첫 화면에서 "예시부터 볼래요".
  const [exampleEntry, setExampleEntry] = useState<"ad" | "pick">("pick");
  const [isFindingVideo, setIsFindingVideo] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [isAccountSheetOpen, setIsAccountSheetOpen] = useState(false);
  const [accountErrorMessage, setAccountErrorMessage] = useState("");

  const trimmedInput = inputText.trim();
  // 사진 카드에서 고른 것들. 직접 적기를 누르면 입력 칸이 나온다. + 버튼 창은 뭔가 담으러 온 거라 입력 칸부터.
  const [pickedKeys, setPickedKeys] = useState<string[]>([]);
  const [showManual, setShowManual] = useState(isSheet || Boolean(initialText));
  const { notifyRecipesSaved } = useImportJobs();

  useEffect(() => {
    if (isSheet) {
      return;
    }
    let active = true;
    queueMicrotask(() => {
      if (!active) {
        return;
      }
      const parsed = parseOAuthErrorFromUrl(window.location.href);
      if (!parsed) {
        return;
      }
      setAccountErrorMessage(parsed.message);
      setIsAccountSheetOpen(true);
      router.replace(parsed.cleanHref);
    });
    return () => {
      active = false;
    };
  }, [router, isSheet]);

  // 광고 링크(?start=tofu)로 들어오면 세 갈래를 건너뛰고 광고 속 재료의 예시 코스를 바로 보여 준다.
  useEffect(() => {
    if (isSheet || initialText) {
      return;
    }
    let active = true;
    queueMicrotask(() => {
      if (!active) {
        return;
      }
      const start = new URLSearchParams(window.location.search).get("start");
      if (!isExampleCourseKey(start)) {
        return;
      }
      setExampleKey(start);
      setExampleEntry("ad");
      setMode("example");
    });
    return () => {
      active = false;
    };
  }, [isSheet, initialText]);

  const exampleCourse = EXAMPLE_COURSES[exampleKey];

  // 예시 코스가 화면에 보일 때마다 한 번 남긴다.
  useEffect(() => {
    if (mode !== "example") {
      return;
    }
    track("example_course_view", {
      ingredient: exampleCourse.ingredient,
      entry: exampleEntry,
      where: isSheet ? "sheet" : "home",
    });
  }, [mode, exampleCourse.ingredient, exampleEntry, isSheet]);

  // 이미 담은 영상이면 다시 읽지 않고 그 레시피로 바로 간다.
  useEffect(() => {
    if (!isReady || !userId) {
      return;
    }
    let active = true;
    fetchUserRecipes(userId)
      .then((list) => {
        if (active) {
          setSavedRecipes(list);
        }
      })
      .catch((error) => {
        console.error("Failed to fetch saved recipes for home:", error);
      });
    return () => {
      active = false;
    };
  }, [isReady, userId, recipesRevision]);

  function findSavedRecipe(videoId: string | null, url: string | null): Recipe | null {
    const list = user ? savedRecipes : [];
    return (
      list.find(
        (recipe) =>
          (videoId && recipe.video_id === videoId) ||
          (url && (recipe.source_url === url || recipe.video_url === url)),
      ) ?? null
    );
  }

  async function findTopVideo(menu: string): Promise<CourseVideo | null> {
    const accessToken = await getSupabaseAccessToken();
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (accessToken) {
      headers.Authorization = `Bearer ${accessToken}`;
    }
    const response = await fetch("/api/youtube/search", {
      method: "POST",
      headers,
      body: JSON.stringify({ menu }),
    });
    const data = (await response.json().catch(() => ({}))) as {
      videos?: CourseVideo[];
      error?: string;
    };
    if (!response.ok || !Array.isArray(data.videos)) {
      throw new Error(data.error?.trim() || "영상을 찾는 중 문제가 생겼어요");
    }
    return data.videos[0] ?? null;
  }

  function togglePick(key: string) {
    setPickedKeys((prev) =>
      prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key],
    );
  }

  async function savePicks() {
    if (pickedKeys.length === 0 || isFindingVideo) {
      return;
    }
    setErrorMessage("");
    setIsFindingVideo(true);
    try {
      const saved: Recipe[] = [];
      for (const pick of WISH_PICKS.filter((item) => pickedKeys.includes(item.key))) {
        saved.push(
          await createQuickWish({
            userId,
            name: pick.label,
            kind: pick.kind,
            photoUrl: `/wish-picks/${pick.key}.jpg`,
          }),
        );
      }
      track("wish_picks", { count: saved.length, keys: pickedKeys.join(",") });
      setPickedKeys([]);
      notifyRecipesSaved(saved);
      onClose?.();
    } catch (error) {
      console.error("Failed to save picks:", error);
      setErrorMessage("담지 못했어요. 잠시 뒤에 다시 해 주세요.");
    } finally {
      setIsFindingVideo(false);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isPicking) {
      void savePicks();
      return;
    }
    if (wishKind === "place" && mode === "menu") {
      void savePlace(trimmedInput);
      return;
    }
    void startFromText(trimmedInput, "typed");
  }

  async function savePlace(name: string) {
    if (!name || isFindingVideo) {
      return;
    }
    (document.activeElement as HTMLElement | null)?.blur();
    setErrorMessage("");
    setIsFindingVideo(true);
    try {
      const place = await createPlaceWish({ userId, name });
      track("place_save", { name: name.slice(0, 40), where: isSheet ? "sheet" : "home" });
      onClose?.();
      router.push(`/recipe/${place.id}?saved=1`);
    } catch (error) {
      console.error("Failed to save a place:", error);
      setErrorMessage("가게를 담지 못했어요. 잠시 뒤에 다시 해 주세요.");
    } finally {
      setIsFindingVideo(false);
    }
  }

  function handlePickExample(menu: string) {
    setInputText(menu);
    track("example_menu", { menu, mode });
    void startFromText(menu, "example");
  }

  async function startFromText(
    text: string,
    how: "typed" | "example" | "auto" = "typed",
  ) {
    if (!text || isFindingVideo) {
      return;
    }
    const isRecipeText = looksLikeRecipeText(text);
    track("start", {
      kind: isRecipeText ? "text" : looksLikeLink(text) ? "link" : "menu",
      text: text.slice(0, 200),
      how,
      mode,
      where: isSheet ? "sheet" : "home",
    });
    (document.activeElement as HTMLElement | null)?.blur();
    setErrorMessage("");

    if (isRecipeText) {
      startImportInputJob(text, null);
      openActiveImportModal();
      onClose?.();
      return;
    }

    if (looksLikeLink(text)) {
      const saved = findSavedRecipe(extractYouTubeVideoId(text), text);
      if (saved) {
        onClose?.();
        openRecipe(router, saved.id);
        return;
      }
      startImportInputJob(text, null);
      openActiveImportModal();
      onClose?.();
      return;
    }

    const menu = text.slice(0, MAX_MENU_LENGTH);
    setIsFindingVideo(true);
    try {
      const video = await findTopVideo(menu);
      if (!video) {
        setErrorMessage(`${menu} 영상을 찾지 못했어요. 다른 이름으로 써 주세요.`);
        return;
      }
      const saved = findSavedRecipe(video.video_id, video.url);
      if (saved) {
        onClose?.();
        openRecipe(router, saved.id);
        return;
      }
      startImportInputJob(video.url, null, {
        title: video.title,
        thumbnailUrl: video.thumbnail_url,
        menuName: menu,
      });
      openActiveImportModal();
      onClose?.();
    } catch (error) {
      console.error("Failed to find a video for menu:", error);
      setErrorMessage(
        error instanceof Error ? error.message : "영상을 찾는 중 문제가 생겼어요",
      );
    } finally {
      setIsFindingVideo(false);
    }
  }

  const autoStartedRef = useRef(false);
  useEffect(() => {
    if (!autoStart || autoStartedRef.current || !initialText.trim()) {
      return;
    }
    autoStartedRef.current = true;
    queueMicrotask(() => {
      void startFromText(initialText.trim(), "auto");
    });
    // 처음 열릴 때 한 번만 시작한다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoStart, initialText]);

  async function handlePaste() {
    try {
      const text = await navigator.clipboard.readText();
      if (looksLikeRecipeText(text)) {
        // 한 줄 입력칸에 넣으면 줄바꿈이 사라지니 바로 읽는다.
        void startFromText(text.trim(), "typed");
        return;
      }
      if (text.trim()) {
        setInputText(text.trim());
        setErrorMessage("");
      }
    } catch {
      // 붙여넣기 권한이 없으면 사람이 직접 붙여넣는다.
    }
  }

  function pickMode(next: Exclude<EntryMode, "pick">) {
    track("entry_pick", { choice: next, where: isSheet ? "sheet" : "home" });
    if (next === "example") {
      setExampleKey(DEFAULT_EXAMPLE_COURSE);
      setExampleEntry("pick");
    }
    setErrorMessage("");
    setMode(next);
  }

  function backToPick() {
    setInputText("");
    setErrorMessage("");
    setMode("menu");
  }

  const backButton = (
    <button
      type="button"
      onClick={backToPick}
      className="-ml-1 flex items-center gap-1 py-1 text-[15px] font-medium text-muted active:opacity-60"
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="h-4 w-4"
        aria-hidden="true"
      >
        <path
          d="M15 5L8 12L15 19"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      다시 고르기
    </button>
  );

  const pickNode = (
    <main className={isSheet ? "px-6 pt-2" : "px-6 pt-9"}>
      <h1 className="text-[26px] leading-[1.38] font-bold tracking-[-0.02em] text-foreground">
        부지런하지 않아도
        <br />
        나를 챙기는 한 끼
      </h1>
      <p className="mt-2.5 text-[15px] leading-relaxed text-muted">
        남은 재료로 거의 그대로, 살짝 다르게, 완전 새롭게 중에 골라 먹어요
      </p>
      <div className="mt-10 flex flex-col gap-3">
        {ENTRY_CHOICES.map((choice) => (
          <button
            key={choice.mode}
            type="button"
            onClick={() => pickMode(choice.mode)}
            className="flex w-full items-center justify-between rounded-2xl bg-surface px-5 py-5 text-left text-[17px] font-semibold text-foreground transition-[transform,background-color] active:scale-[0.98] active:bg-surface-pressed"
          >
            {choice.label}
            <svg
              viewBox="0 0 24 24"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              className="h-5 w-5 shrink-0 text-hint"
              aria-hidden="true"
            >
              <path
                d="M9 5L16 12L9 19"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
        ))}
      </div>
    </main>
  );

  const exampleNode = (
    <div className="flex flex-1 flex-col">
      <main className={isSheet ? "px-6 pt-2" : "px-6 pt-7"}>
        {backButton}
        <h1 className="mt-3 text-[24px] leading-snug font-semibold tracking-[-0.02em] text-foreground">
          {exampleCourse.ingredient} 코스
        </h1>
        <p className="mt-1 text-[15px] text-muted">{exampleCourse.meals.length}끼</p>
        <ol className="mt-4 flex flex-col">
          {exampleCourse.meals.map((meal, index) => (
            <li key={meal.name} className="border-b border-line last:border-b-0">
              <div className="flex items-center gap-3.5 py-3">
                <span className="w-5 shrink-0 text-center text-[15px] font-medium text-point-ink">
                  {index + 1}
                </span>
                <div className="relative aspect-video w-[120px] shrink-0 overflow-hidden rounded-xl bg-surface">
                  <Image
                    src={meal.thumbnailUrl}
                    alt=""
                    fill
                    unoptimized
                    sizes="120px"
                    className="object-cover"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="line-clamp-2 text-[16px] leading-snug font-medium text-foreground">
                    {meal.name}
                  </p>
                  {meal.shared && (
                    <p className="mt-1 truncate text-[13px] text-muted">
                      이어 쓰는 재료 {meal.shared.join(", ")}
                    </p>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ol>
        <button
          type="button"
          onClick={() => pickMode("ingredient")}
          className="mt-6 text-[15px] font-medium text-muted underline underline-offset-4 active:opacity-60"
        >
          다른 재료로 할래요
        </button>
      </main>
      <div className="sticky bottom-0 mt-auto bg-background px-5 pt-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        <button
          type="button"
          disabled={isFindingVideo}
          onClick={() => {
            track("example_course_start", {
              ingredient: exampleCourse.ingredient,
              entry: exampleEntry,
            });
            void startFromText(
              `https://www.youtube.com/watch?v=${exampleCourse.firstVideoId}`,
              "example",
            );
          }}
          className="h-14 w-full rounded-2xl bg-point text-[17px] font-semibold text-white transition-[transform,opacity] active:scale-[0.98] disabled:opacity-80 disabled:active:scale-100"
        >
          {isFindingVideo ? "영상을 찾고 있어요" : `${exampleCourse.ingredient}로 시작하기`}
        </button>
      </div>
    </div>
  );

  const isIngredientMode = mode === "ingredient";
  const isPicking = mode === "menu" && !showManual;
  const exampleChips = isIngredientMode ? EXAMPLE_INGREDIENTS : EXAMPLE_MENUS;

  const inputNode = (
    <>
        <main className={isSheet ? "px-6 pt-2" : "px-6 pt-7"}>
          {isIngredientMode && backButton}
          {isIngredientMode ? (
            <h1 className="mt-3 text-[24px] leading-[1.38] font-bold tracking-[-0.02em] text-foreground">
              어떤 재료로 해 먹을까요?
            </h1>
          ) : (
            <>
              <h1
                className={`${isSheet ? "mt-1" : "mt-2"} text-[26px] leading-[1.38] font-bold tracking-[-0.02em] text-foreground`}
              >
                먹고 싶었던 거,
                <br />
                {isPicking ? "눌러서 담아요" : "여기 모아 둬요"}
              </h1>
              <p className="mt-2.5 text-[15px] leading-relaxed text-muted">
                {isPicking
                  ? "보다가 \u201c아 이거\u201d 싶은 걸 골라요."
                  : "숏츠나 인스타에서 본 음식도, 가 보고 싶은 가게도 괜찮아요."}
              </p>
              {!isPicking && (
              <div className="mt-6 inline-flex rounded-full bg-band p-1">
                {(
                  [
                    ["food", "음식"],
                    ["place", "가게"],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => {
                      setWishKind(key);
                      setErrorMessage("");
                    }}
                    aria-pressed={wishKind === key}
                    className={`rounded-full px-5 py-2 text-[14px] font-semibold transition-colors ${
                      wishKind === key
                        ? "bg-background text-foreground shadow-[0_1px_4px_rgba(0,0,0,0.08)]"
                        : "text-muted"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              )}
            </>
          )}

          {isPicking ? (
            <>
              <div className="mt-6 grid grid-cols-3 gap-x-2.5 gap-y-3.5">
                {WISH_PICKS.map((pick) => {
                  const picked = pickedKeys.includes(pick.key);
                  return (
                    <button
                      key={pick.key}
                      type="button"
                      aria-pressed={picked}
                      onClick={() => togglePick(pick.key)}
                      className="flex min-w-0 flex-col text-center transition-transform active:scale-[0.97]"
                    >
                      <span
                        className="relative aspect-square w-full overflow-hidden rounded-2xl bg-surface"
                      >
                        <Image
                          src={`/wish-picks/${pick.key}.jpg`}
                          alt=""
                          fill
                          unoptimized
                          sizes="130px"
                          className="object-cover"
                        />
                        {picked && <span className="absolute inset-0 rounded-2xl ring-[3px] ring-point ring-inset" />}
                        <span
                          className={`absolute top-1.5 right-1.5 flex h-6 w-6 items-center justify-center rounded-full text-[15px] font-semibold ${
                            picked ? "bg-point text-white" : "bg-white/95 text-point-ink"
                          }`}
                        >
                          {picked ? (
                            <svg viewBox="0 0 24 24" fill="none" className="h-3.5 w-3.5" aria-hidden="true">
                              <path d="M5 12.5L10 17L19 7" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
                            </svg>
                          ) : (
                            "+"
                          )}
                        </span>
                      </span>
                      <span className="mt-1.5 truncate text-[14px] font-semibold text-foreground">
                        {pick.label}
                      </span>
                    </button>
                  );
                })}
              </div>
              {errorMessage && (
                <p className="mt-3 text-sm leading-relaxed text-danger">{errorMessage}</p>
              )}
              <button
                type="button"
                onClick={() => {
                  setShowManual(true);
                  track("wish_manual_open", { picked: pickedKeys.length });
                }}
                className="mx-auto mt-6 block text-[14px] text-muted underline underline-offset-4"
              >
                찾는 게 없으면 직접 적어요
              </button>
            </>
          ) : (
          <>
          <div className="mt-6 flex items-end gap-3 border-b-2 border-line pb-3 transition-colors focus-within:border-point">
            <input
              type="text"
              value={inputText}
              onChange={(event) => {
                setInputText(event.target.value);
                if (errorMessage) {
                  setErrorMessage("");
                }
              }}
              onPaste={(event) => {
                const pasted = event.clipboardData.getData("text");
                if (looksLikeRecipeText(pasted)) {
                  event.preventDefault();
                  void startFromText(pasted.trim(), "typed");
                }
              }}
              placeholder={
                isIngredientMode
                  ? "재료 이름"
                  : wishKind === "place"
                    ? "가게 이름"
                    : "메뉴 이름이나 링크"
              }
              enterKeyHint="go"
              autoComplete="off"
              disabled={isFindingVideo}
              className="min-w-0 flex-1 bg-transparent text-[22px] font-semibold tracking-[-0.01em] text-foreground placeholder:font-medium placeholder:text-hint focus:outline-none disabled:opacity-60"
            />
            {!trimmedInput && !isIngredientMode && wishKind === "food" && (
              <button
                type="button"
                onClick={() => void handlePaste()}
                className="mb-0.5 shrink-0 rounded-lg bg-surface px-3 py-1.5 text-sm font-semibold text-foreground active:bg-surface-pressed"
              >
                붙여넣기
              </button>
            )}
          </div>

          {errorMessage && (
            <p className="mt-3 text-sm leading-relaxed text-danger">{errorMessage}</p>
          )}

          {!trimmedInput && isIngredientMode && (
            // 누르면 바로 시작하는 예시라, 여러 개 고르는 태그처럼 보이지 않게 사진 타일로 둔다(토스 홈 추천 서비스 모양).
            // 이름표는 토스 송금 화면의 "최근 보낸 계좌"처럼 짧게 붙여 입력칸과 둘 중 하나라는 게 읽히게 한다.
            <div className="mt-7">
              <p className="mb-2.5 text-[13px] font-semibold text-muted">
                {isIngredientMode ? "추천 재료" : "이런 것부터 담아 봐도 돼요"}
              </p>
              {/* 한 줄에 다 들어가게 둔다. 옆으로 넘기게 했더니 잘린 타일이 깨진 화면처럼 보이고 PC에서는 넘기기도 어려웠다. */}
              <div className={`grid gap-2.5 ${isIngredientMode ? "grid-cols-3" : "grid-cols-4"}`}>
                {exampleChips.map((pick) => (
                  <button
                    key={pick.label}
                    type="button"
                    onClick={() => handlePickExample(pick.label)}
                    className="flex min-w-0 flex-col rounded-xl text-left transition-transform outline-none focus-visible:ring-2 focus-visible:ring-point active:scale-[0.97]"
                  >
                    <span className="relative aspect-[3/4] w-full overflow-hidden rounded-xl bg-surface">
                      <Image
                        src={pick.thumbnailUrl}
                        alt=""
                        fill
                        unoptimized
                        sizes="120px"
                        // 쇼츠 썸네일은 4:3 안에 세로 영상이 가운데 있고 양옆이 흐리게 채워져 있어서, 가운데만 보이게 조금 키운다.
                        className="scale-[1.34] object-cover"
                      />
                    </span>
                    <span className="mt-1.5 line-clamp-2 text-[14px] leading-snug font-medium text-foreground">
                      {pick.label}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
          {mode === "menu" && !isSheet && !initialText && (
            <button
              type="button"
              onClick={() => setShowManual(false)}
              className="mx-auto mt-7 block text-[14px] text-muted underline underline-offset-4"
            >
              사진에서 고를래요
            </button>
          )}
          </>
          )}
        </main>

        <div className="sticky bottom-0 mt-auto bg-background px-5 pt-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          <button
            type="submit"
            disabled={(isPicking ? pickedKeys.length === 0 : !trimmedInput) || isFindingVideo}
            className={`h-14 w-full rounded-2xl bg-point text-[17px] font-semibold text-white transition-[transform,opacity] active:scale-[0.98] disabled:active:scale-100 ${
              isFindingVideo ? "disabled:opacity-80" : "disabled:opacity-30"
            }`}
          >
            {isPicking
              ? isFindingVideo
                ? "담고 있어요"
                : pickedKeys.length > 0
                  ? `${pickedKeys.length}개 담기`
                  : "먹고 싶었던 걸 눌러 주세요"
              : wishKind === "place" && !isIngredientMode
              ? isFindingVideo
                ? "담고 있어요"
                : "가게 담기"
              : isFindingVideo
                ? "영상을 찾고 있어요"
                : "담기"}
          </button>
        </div>
    </>
  );

  const formNode = (
      <form
        onSubmit={handleSubmit}
        className={`flex flex-1 flex-col bg-background ${
          isSheet ? "" : "mt-2 rounded-t-[28px]"
        }`}
      >
        {mode === "pick" ? pickNode : mode === "example" ? exampleNode : inputNode}
      </form>
  );

  if (isSheet) {
    return (
      <div
        className="fixed inset-0 z-40 flex items-end justify-center bg-black/35"
        onClick={onClose}
      >
        <div
          className="sheet-up flex max-h-[92dvh] min-h-[78dvh] w-full max-w-[430px] flex-col overflow-y-auto rounded-t-[28px] bg-background"
          onClick={(event) => event.stopPropagation()}
        >
          <div className="flex justify-end px-3 pt-3">
            <button
              type="button"
              onClick={onClose}
              aria-label="닫기"
              className="flex h-10 w-10 items-center justify-center rounded-full text-foreground active:bg-surface"
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
                className="h-5 w-5"
                aria-hidden="true"
              >
                <path d="M6 6L18 18M18 6L6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              </svg>
            </button>
          </div>
          {formNode}
        </div>
      </div>
    );
  }

  return (
    <div className="relative flex flex-1 flex-col bg-band">
      <header className="flex h-16 shrink-0 items-center justify-between px-4 pt-2">
        {showBack ? (
          <button
            type="button"
            onClick={() => navigateBackOrFallback(router, "/")}
            aria-label="뒤로 가기"
            className="-ml-1 flex h-10 w-10 items-center justify-center rounded-full text-foreground"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              className="h-6 w-6"
              aria-hidden="true"
            >
              <path
                d="M15 5L8 12L15 19"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
        ) : (
          <span
            className={`${fredoka.className} pl-1 text-[22px] leading-none font-semibold tracking-tight text-point`}
          >
            Palette Kitchen
          </span>
        )}

        {!showBack && (
          <div className="flex items-center gap-1.5">
          <RemainingImportsBadge />
          <AccountButton
            onClick={() => {
              setAccountErrorMessage("");
              setIsAccountSheetOpen(true);
            }}
          />
          </div>
        )}
      </header>

      {formNode}

      <AccountSheet
        isOpen={isAccountSheetOpen}
        onClose={() => setIsAccountSheetOpen(false)}
        errorMessage={accountErrorMessage}
        onErrorMessageChange={setAccountErrorMessage}
      />
    </div>
  );
}
