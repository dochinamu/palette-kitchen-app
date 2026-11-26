"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import type { ReadRecipesResponse } from "@/types/recipe";

type FlowStep = "sheet" | "reading" | "error" | "select";

interface ImportRecipeFlowProps {
  isOpen: boolean;
  onClose: () => void;
  onResultReady?: (result: ReadRecipesResponse) => void;
}

const PROGRESS_DURATION_MS = 10_000;
const MAX_WAITING_PROGRESS = 90;

export function ImportRecipeFlow({
  isOpen,
  onClose,
  onResultReady,
}: ImportRecipeFlowProps) {
  const [step, setStep] = useState<FlowStep>("sheet");
  const [url, setUrl] = useState("");
  const [submittedUrl, setSubmittedUrl] = useState("");
  const [progress, setProgress] = useState(0);
  const [errorMessage, setErrorMessage] = useState("");
  const [result, setResult] = useState<ReadRecipesResponse | null>(null);

  const abortControllerRef = useRef<AbortController | null>(null);
  const progressTimerRef = useRef<number | null>(null);
  const finishTimerRef = useRef<number | null>(null);

  const clearTimers = useCallback(() => {
    if (progressTimerRef.current !== null) {
      window.clearInterval(progressTimerRef.current);
      progressTimerRef.current = null;
    }
    if (finishTimerRef.current !== null) {
      window.clearTimeout(finishTimerRef.current);
      finishTimerRef.current = null;
    }
  }, []);

  const resetAndClose = useCallback(() => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    clearTimers();
    setStep("sheet");
    setUrl("");
    setSubmittedUrl("");
    setProgress(0);
    setErrorMessage("");
    setResult(null);
    onClose();
  }, [clearTimers, onClose]);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
      clearTimers();
    };
  }, [clearTimers]);

  async function handlePaste() {
    try {
      const clipboardText = await navigator.clipboard.readText();
      if (clipboardText) {
        setUrl(clipboardText.trim());
      }
    } catch {
      // Ignore clipboard permission denial silently
    }
  }

  async function startReading(targetUrl: string) {
    const trimmed = targetUrl.trim();
    if (!trimmed) {
      return;
    }

    abortControllerRef.current?.abort();
    clearTimers();

    const controller = new AbortController();
    abortControllerRef.current = controller;

    setSubmittedUrl(trimmed);
    setErrorMessage("");
    setResult(null);
    setProgress(0);
    setStep("reading");

    const startedAt = Date.now();
    progressTimerRef.current = window.setInterval(() => {
      const elapsed = Date.now() - startedAt;
      const ratio = Math.min(elapsed / PROGRESS_DURATION_MS, 1);
      setProgress(ratio * MAX_WAITING_PROGRESS);
      if (ratio >= 1 && progressTimerRef.current !== null) {
        window.clearInterval(progressTimerRef.current);
        progressTimerRef.current = null;
      }
    }, 50);

    try {
      const response = await fetch("/api/read", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ url: trimmed }),
        signal: controller.signal,
      });

      const data = (await response.json()) as
        | ReadRecipesResponse
        | { error?: string };

      if (controller.signal.aborted) {
        return;
      }

      clearTimers();

      if (!response.ok || "error" in data || !("recipes" in data)) {
        const message =
          "error" in data && typeof data.error === "string" && data.error.trim()
            ? data.error
            : "영상을 분석하는 중 문제가 생겼어요";
        setErrorMessage(message);
        setStep("error");
        return;
      }

      if (!Array.isArray(data.recipes) || data.recipes.length === 0) {
        setErrorMessage("이 영상에서 레시피를 찾지 못했어요");
        setStep("error");
        return;
      }

      setProgress(100);
      setResult(data);
      finishTimerRef.current = window.setTimeout(() => {
        if (onResultReady) {
          onResultReady(data);
        }
        setStep("select");
      }, 280);
    } catch (error) {
      if (controller.signal.aborted) {
        return;
      }
      clearTimers();
      console.error("Failed to read recipe:", error);
      setErrorMessage("영상을 분석하는 중 문제가 생겼어요");
      setStep("error");
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void startReading(url);
  }

  if (!isOpen) {
    return null;
  }

  if (step === "sheet") {
    return (
      <div
        className="fixed inset-0 z-40 flex items-end justify-center bg-black/35"
        onClick={resetAndClose}
      >
        <div
          className="w-full max-w-[430px] rounded-t-2xl bg-background px-5 pt-6 pb-8 shadow-[0_-8px_28px_rgba(31,26,23,0.12)]"
          onClick={(event) => event.stopPropagation()}
        >
          <h2 className="text-lg font-bold tracking-tight text-foreground">
            레시피 가져오기
          </h2>

          <form onSubmit={handleSubmit} className="mt-4 flex flex-col gap-3.5">
            <div className="flex items-center gap-2 rounded-xl border border-line bg-background px-3.5 py-2.5 focus-within:border-tomato">
              <input
                type="text"
                inputMode="url"
                value={url}
                onChange={(event) => setUrl(event.target.value)}
                placeholder="유튜브 영상 링크를 붙여 주세요"
                autoFocus
                className="min-w-0 flex-1 bg-transparent text-sm text-foreground placeholder:text-muted focus:outline-none"
              />
              <button
                type="button"
                onClick={handlePaste}
                className="shrink-0 text-sm font-semibold text-tomato"
              >
                붙여넣기
              </button>
            </div>

            <button
              type="submit"
              disabled={!url.trim()}
              className="w-full rounded-xl bg-tomato py-3.5 text-[15px] font-semibold text-white transition-opacity disabled:opacity-40"
            >
              레시피 읽기
            </button>
          </form>
        </div>
      </div>
    );
  }

  if (step === "reading") {
    return (
      <div className="fixed inset-0 z-40 flex justify-center bg-background">
        <div className="flex h-full w-full max-w-[430px] flex-col bg-background">
          <header className="flex items-center px-4 py-4">
            <button
              type="button"
              onClick={resetAndClose}
              aria-label="취소"
              className="flex h-10 w-10 items-center justify-center rounded-full text-foreground"
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
                className="h-5 w-5"
                aria-hidden="true"
              >
                <path
                  d="M6 6L18 18M18 6L6 18"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
              </svg>
            </button>
          </header>

          <main className="flex flex-1 flex-col items-center justify-center px-7 pb-20 text-center">
            <h2 className="text-lg font-bold tracking-tight text-foreground">
              레시피를 읽고 있어요
            </h2>

            <div className="mt-6 h-2 w-full overflow-hidden rounded-full bg-placeholder">
              <div
                className="h-full rounded-full bg-tomato transition-[width] duration-150 ease-out"
                style={{ width: `${Math.round(progress)}%` }}
              />
            </div>

            <p className="mt-4 w-full truncate text-xs text-muted">
              {submittedUrl}
            </p>
          </main>
        </div>
      </div>
    );
  }

  if (step === "error") {
    return (
      <div className="fixed inset-0 z-40 flex justify-center bg-background">
        <div className="flex h-full w-full max-w-[430px] flex-col bg-background">
          <header className="flex items-center px-4 py-4">
            <button
              type="button"
              onClick={resetAndClose}
              aria-label="닫기"
              className="flex h-10 w-10 items-center justify-center rounded-full text-foreground"
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
                className="h-5 w-5"
                aria-hidden="true"
              >
                <path
                  d="M6 6L18 18M18 6L6 18"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
              </svg>
            </button>
          </header>

          <main className="flex flex-1 flex-col items-center justify-center px-7 pb-20 text-center">
            <p className="text-[15px] font-medium leading-relaxed text-foreground">
              {errorMessage}
            </p>

            <div className="mt-6 flex w-full flex-col gap-2.5">
              <button
                type="button"
                onClick={() => void startReading(submittedUrl)}
                className="w-full rounded-xl bg-tomato py-3.5 text-[15px] font-semibold text-white"
              >
                다시 시도
              </button>
              <button
                type="button"
                onClick={resetAndClose}
                className="w-full rounded-xl border border-line bg-background py-3.5 text-[15px] font-medium text-foreground"
              >
                닫기
              </button>
            </div>
          </main>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-40 flex justify-center bg-background">
      <div className="flex h-full w-full max-w-[430px] flex-col bg-background">
        <header className="flex items-center px-4 py-4">
          <button
            type="button"
            onClick={resetAndClose}
            aria-label="닫기"
            className="flex h-10 w-10 items-center justify-center rounded-full text-foreground"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              className="h-5 w-5"
              aria-hidden="true"
            >
              <path
                d="M6 6L18 18M18 6L6 18"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              />
            </svg>
          </button>
        </header>
        <main className="flex flex-1 flex-col items-center justify-center px-7 pb-20 text-center">
          <h2 className="text-lg font-bold tracking-tight text-foreground">
            레시피를 {result?.recipes.length ?? 0}개 찾았어요
          </h2>
          <button
            type="button"
            onClick={resetAndClose}
            className="mt-6 w-full rounded-xl border border-line bg-background py-3.5 text-[15px] font-medium text-foreground"
          >
            닫기
          </button>
        </main>
      </div>
    </div>
  );
}
