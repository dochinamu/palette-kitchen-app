"use client";

import { useState, type FormEvent } from "react";
import { updateRecipeEaten, updateRecipeWishNote } from "@/lib/recipes";
import { track } from "@/lib/track";
import type { EatenHow, Recipe } from "@/types/recipe";

const NOTE_CHIPS = ["월급날", "이번 주말", "시험 끝나면", "생일에", "한국 가면"];

type Choice = {
  how: EatenHow;
  title: string;
  sub: string;
};

function choicesFor(recipe: Recipe): Choice[] {
  const name = recipe.name || "이 메뉴";
  const go: Choice = {
    how: "go",
    title: "가서 먹을래요",
    sub: "지도에서 가까운 곳을 찾아 줘요.",
  };
  const order: Choice = {
    how: "order",
    title: "시켜 먹을래요",
    sub: `${name} 이름을 복사하고 배달앱을 열어 줘요.`,
  };
  const cook: Choice = {
    how: "cook",
    title: "해 먹을래요",
    sub: "담아 둔 레시피를 보면서 만들어요.",
  };
  if (recipe.kind === "place") {
    return [go, order];
  }
  const hasRecipe = recipe.steps.length > 0;
  return hasRecipe ? [cook, order, go] : [order, go];
}

function formatEatenDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  return `${date.getMonth() + 1}월 ${date.getDate()}일`;
}

const EATEN_HOW_TEXT: Record<EatenHow, string> = {
  cook: "해 먹었어요",
  order: "시켜 먹었어요",
  go: "가서 먹었어요",
};

export function WishActions({
  recipe,
  userId,
  onChange,
  onCook,
}: {
  recipe: Recipe;
  userId: string;
  onChange: (next: Recipe) => void;
  onCook: () => void;
}) {
  const [isSheetOpen, setIsSheetOpen] = useState(false);
  const [isWriting, setIsWriting] = useState(false);
  const [draft, setDraft] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const note = recipe.wish_note ?? null;
  const isCustomNote = note !== null && !NOTE_CHIPS.includes(note);

  async function saveNote(next: string | null) {
    if (isSaving) {
      return;
    }
    const previous = recipe;
    onChange({ ...recipe, wish_note: next });
    setIsSaving(true);
    try {
      await updateRecipeWishNote({ recipeId: recipe.id, userId, note: next });
      track("wish_note", { recipe_id: recipe.id, note: next ?? "" });
    } catch (error) {
      console.error("Failed to save wish note:", error);
      onChange(previous);
    } finally {
      setIsSaving(false);
    }
  }

  function handleDraftSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = draft.trim();
    setIsWriting(false);
    setDraft("");
    if (text) {
      void saveNote(text);
    }
  }

  async function markEaten(how: EatenHow | null) {
    const previous = recipe;
    onChange({
      ...recipe,
      eaten_how: how,
      eaten_at: how ? new Date().toISOString() : null,
    });
    try {
      await updateRecipeEaten({ recipeId: recipe.id, userId, how });
      track(how ? "wish_eat" : "wish_restore", { recipe_id: recipe.id, how: how ?? "" });
    } catch (error) {
      console.error("Failed to update eaten state:", error);
      onChange(previous);
    }
  }

  async function handleChoice(how: EatenHow) {
    setIsSheetOpen(false);
    void markEaten(how);
    const name = recipe.name || "";

    if (how === "cook") {
      onCook();
      return;
    }

    if (how === "go") {
      window.open(
        `https://map.naver.com/p/search/${encodeURIComponent(name)}`,
        "_blank",
        "noopener,noreferrer",
      );
      return;
    }

    try {
      await navigator.clipboard.writeText(name);
      setNotice("메뉴 이름을 복사했어요. 배달앱에서 붙여 넣어 찾아보세요.");
    } catch {
      setNotice("배달앱에서 메뉴 이름으로 찾아보세요.");
    }
    if (/Android|iPhone|iPad/i.test(navigator.userAgent)) {
      window.location.assign("baemin://");
    }
  }

  if (recipe.eaten_at) {
    const howText = recipe.eaten_how ? EATEN_HOW_TEXT[recipe.eaten_how] : "먹었어요";
    return (
      <section className="mt-5 rounded-2xl bg-band px-4 py-4">
        <p className="text-[15px] font-semibold text-foreground">
          {formatEatenDate(recipe.eaten_at)}에 {howText}.
        </p>
        {notice && <p className="mt-1.5 text-[13px] text-muted">{notice}</p>}
        <button
          type="button"
          onClick={() => {
            setNotice(null);
            void markEaten(null);
          }}
          className="mt-3 text-sm text-muted underline underline-offset-4"
        >
          다시 먹고 싶은 것에 담기
        </button>
      </section>
    );
  }

  return (
    <section className="mt-5">
      <p className="text-[13px] font-semibold text-muted">언제 먹을래요?</p>
      <div className="mt-2.5 flex flex-wrap gap-2">
        {NOTE_CHIPS.map((chip) => {
          const selected = note === chip;
          return (
            <button
              key={chip}
              type="button"
              disabled={isSaving}
              onClick={() => void saveNote(selected ? null : chip)}
              className={`rounded-full px-3.5 py-1.5 text-[13px] font-medium transition-colors ${
                selected
                  ? "bg-point-light text-point-ink"
                  : "border border-line bg-background text-foreground"
              }`}
            >
              {chip}
            </button>
          );
        })}
        {isCustomNote && (
          <button
            type="button"
            onClick={() => void saveNote(null)}
            className="rounded-full bg-point-light px-3.5 py-1.5 text-[13px] font-medium text-point-ink"
          >
            {note}
          </button>
        )}
        {!isWriting && (
          <button
            type="button"
            onClick={() => setIsWriting(true)}
            className="rounded-full border border-dashed border-line px-3.5 py-1.5 text-[13px] font-medium text-muted"
          >
            직접 적기
          </button>
        )}
      </div>
      {isWriting && (
        <form onSubmit={handleDraftSubmit} className="mt-2.5 flex gap-2">
          <input
            autoFocus
            value={draft}
            maxLength={20}
            onChange={(event) => setDraft(event.target.value)}
            placeholder="예: 기말 끝나는 날"
            className="min-w-0 flex-1 rounded-xl border border-line bg-background px-3.5 py-2.5 text-sm text-foreground outline-none placeholder:text-placeholder focus:border-point"
          />
          <button
            type="submit"
            className="shrink-0 rounded-xl bg-point px-4 text-sm font-semibold text-white"
          >
            적기
          </button>
        </form>
      )}

      <button
        type="button"
        onClick={() => setIsSheetOpen(true)}
        className="mt-5 w-full rounded-xl bg-point py-3.5 text-[15px] font-semibold text-white transition-opacity active:opacity-80"
      >
        오늘 이거 먹을래요
      </button>

      {isSheetOpen && (
        <div
          className="fixed inset-0 z-40 flex items-end justify-center bg-black/35"
          onClick={() => setIsSheetOpen(false)}
        >
          <div
            className="w-full max-w-[430px] rounded-t-2xl bg-background px-5 pt-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-[0_-8px_28px_rgba(31,26,23,0.12)]"
            onClick={(event) => event.stopPropagation()}
          >
            <h2 className="text-lg font-bold tracking-tight text-foreground">
              오늘 어떻게 먹을래요?
            </h2>
            <div className="mt-4 flex flex-col gap-2.5">
              {choicesFor(recipe).map((choice, index) => (
                <button
                  key={choice.how}
                  type="button"
                  onClick={() => void handleChoice(choice.how)}
                  className={`rounded-2xl border px-4 py-3.5 text-left active:bg-surface ${
                    index === 0 ? "border-point bg-point-light/40" : "border-line"
                  }`}
                >
                  <span className="block text-[15px] font-semibold text-foreground">
                    {choice.title}
                  </span>
                  <span className="mt-0.5 block text-[13px] text-muted">{choice.sub}</span>
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setIsSheetOpen(false)}
              className="mt-4 w-full py-2 text-sm text-muted"
            >
              다음에 먹을래요
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
