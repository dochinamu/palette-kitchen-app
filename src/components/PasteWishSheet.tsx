"use client";

import { useEffect, useState, type FormEvent } from "react";
import Image from "next/image";
import { useImportJobs } from "@/components/ImportJobsProvider";
import { createQuickWish } from "@/lib/recipes";
import { track } from "@/lib/track";
import { extractYouTubeVideoId } from "@/lib/youtube";

const NOTE_CHIPS = ["월급날", "시험 끝나면", "이번 주말", "생일에", "한국 가면"];

type Parsed = {
  name: string;
  sourceUrl: string | null;
  source: "manual" | "youtube" | "instagram" | "tiktok" | "web";
  videoId: string | null;
  fromLabel: string;
};

function parseClipboard(text: string): Parsed {
  const trimmed = text.trim();
  const urlMatch = trimmed.match(/https?:\/\/\S+/);
  if (!urlMatch) {
    return {
      name: trimmed.slice(0, 40),
      sourceUrl: null,
      source: "manual",
      videoId: null,
      fromLabel: "복사한 글자예요.",
    };
  }
  const url = urlMatch[0];
  const videoId = extractYouTubeVideoId(url);
  if (videoId) {
    return { name: "", sourceUrl: url, source: "youtube", videoId, fromLabel: "유튜브에서 복사했어요." };
  }
  if (/instagram\.com/i.test(url)) {
    return { name: "", sourceUrl: url, source: "instagram", videoId: null, fromLabel: "인스타그램에서 복사했어요." };
  }
  if (/tiktok\.com/i.test(url)) {
    return { name: "", sourceUrl: url, source: "tiktok", videoId: null, fromLabel: "틱톡에서 복사했어요." };
  }
  return { name: "", sourceUrl: url, source: "web", videoId: null, fromLabel: "링크를 복사했어요." };
}

/**
 * 숏츠나 인스타에서 본 순간 링크만 복사해 두고, 앱에서 한 번 눌러 담는다.
 * 레시피를 읽지 않고 이름과 링크만 담으니 담기 횟수를 쓰지 않는다.
 */
export function PasteWishSheet({
  text,
  userId,
  onClose,
}: {
  text: string;
  userId: string | null;
  onClose: () => void;
}) {
  const { notifyRecipesSaved } = useImportJobs();
  const [parsed] = useState(() => parseClipboard(text));
  const [name, setName] = useState(parsed.name);
  const [note, setNote] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  // 유튜브는 영상 제목을 이름 칸에 미리 넣어 둔다. 고칠 수 있다.
  useEffect(() => {
    if (!parsed.videoId || !parsed.sourceUrl) {
      return;
    }
    let active = true;
    fetch(
      `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(parsed.sourceUrl)}`,
    )
      .then((response) => (response.ok ? response.json() : null))
      .then((data: { title?: string } | null) => {
        const title = data?.title?.replace(/#\S+/g, "").trim();
        if (active && title) {
          setName((current) => current || title.slice(0, 40));
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [parsed]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed || isSaving) {
      return;
    }
    setIsSaving(true);
    setErrorMessage("");
    try {
      const saved = await createQuickWish({
        userId,
        name: trimmed,
        kind: "food",
        videoId: parsed.videoId,
        videoUrl: parsed.videoId ? parsed.sourceUrl : null,
        sourceUrl: parsed.sourceUrl,
        source: parsed.source,
        wishNote: note,
      });
      track("wish_paste", { source: parsed.source, note: note ?? "" });
      notifyRecipesSaved([saved]);
      onClose();
    } catch (error) {
      console.error("Failed to save pasted wish:", error);
      setErrorMessage("담지 못했어요. 잠시 뒤에 다시 해 주세요.");
      setIsSaving(false);
    }
  }

  const thumb = parsed.videoId ? `https://i.ytimg.com/vi/${parsed.videoId}/hqdefault.jpg` : null;

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/35" onClick={onClose}>
      <form
        onSubmit={handleSubmit}
        className="sheet-up w-full max-w-[430px] rounded-t-[28px] bg-background px-5 pt-6 pb-[max(1.5rem,env(safe-area-inset-bottom))]"
        onClick={(event) => event.stopPropagation()}
      >
        <h2 className="text-[19px] font-bold tracking-tight text-foreground">
          방금 복사한 거 담을까요?
        </h2>

        <div className="mt-4 flex items-center gap-3.5">
          {thumb && (
            <span className="relative h-[72px] w-[72px] shrink-0 overflow-hidden rounded-2xl bg-surface">
              <Image src={thumb} alt="" fill unoptimized sizes="72px" className="scale-[1.34] object-cover" />
            </span>
          )}
          <div className="min-w-0 flex-1">
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={40}
              placeholder="뭐였는지 이름을 적어 주세요"
              className="w-full border-b-2 border-line bg-transparent pb-1.5 text-[17px] font-semibold text-foreground outline-none placeholder:font-medium placeholder:text-hint focus:border-point"
            />
            <p className="mt-1.5 text-[13px] text-muted">{parsed.fromLabel}</p>
          </div>
        </div>

        <p className="mt-6 text-[13px] font-semibold text-muted">언제 먹을래요?</p>
        <div className="mt-2.5 flex flex-wrap gap-2">
          {NOTE_CHIPS.map((chip) => (
            <button
              key={chip}
              type="button"
              onClick={() => setNote((current) => (current === chip ? null : chip))}
              className={`rounded-full px-3.5 py-1.5 text-[13px] font-medium ${
                note === chip
                  ? "bg-point-light text-point-ink"
                  : "border border-line bg-background text-foreground"
              }`}
            >
              {chip}
            </button>
          ))}
        </div>

        {errorMessage && <p className="mt-3 text-sm text-danger">{errorMessage}</p>}

        <div className="mt-6 flex gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="h-13 flex-1 rounded-2xl bg-band py-3.5 text-[16px] font-semibold text-foreground"
          >
            아니요
          </button>
          <button
            type="submit"
            disabled={!name.trim() || isSaving}
            className="h-13 flex-1 rounded-2xl bg-point py-3.5 text-[16px] font-semibold text-white disabled:opacity-40"
          >
            {isSaving ? "담고 있어요" : "담기"}
          </button>
        </div>
      </form>
    </div>
  );
}
