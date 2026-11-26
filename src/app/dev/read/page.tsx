"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { getSupabaseAccessToken } from "@/lib/supabase";

export default function DevReadPage() {
  const [url, setUrl] = useState("");
  const [result, setResult] = useState<string>("");
  const [isLoading, setIsLoading] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [durationSeconds, setDurationSeconds] = useState<number | null>(null);
  const startedAtRef = useRef<number | null>(null);

  useEffect(() => {
    if (!isLoading) {
      return;
    }

    const intervalId = window.setInterval(() => {
      if (startedAtRef.current !== null) {
        setElapsedSeconds(
          Math.floor((Date.now() - startedAtRef.current) / 1000),
        );
      }
    }, 1000);

    return () => {
      window.clearInterval(intervalId);
    };
  }, [isLoading]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!url.trim() || isLoading) {
      return;
    }

    const startedAt = Date.now();
    startedAtRef.current = startedAt;
    setIsLoading(true);
    setElapsedSeconds(0);
    setDurationSeconds(null);
    setResult("");

    try {
      const accessToken = await getSupabaseAccessToken();
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      if (accessToken) {
        headers.Authorization = `Bearer ${accessToken}`;
      }

      const response = await fetch("/api/read", {
        method: "POST",
        headers,
        body: JSON.stringify({ url }),
      });

      const data = await response.json();
      setResult(JSON.stringify(data, null, 2));
    } catch {
      setResult(
        JSON.stringify(
          { error: "요청을 보내는 중 네트워크 오류가 발생했어요." },
          null,
          2,
        ),
      );
    } finally {
      setDurationSeconds((Date.now() - startedAt) / 1000);
      startedAtRef.current = null;
      setIsLoading(false);
    }
  }

  return (
    <div className="flex flex-1 flex-col">
      <header className="border-b border-line px-5 py-4">
        <h1 className="text-base font-bold tracking-tight text-foreground">
          /dev/read
        </h1>
      </header>

      <main className="flex flex-1 flex-col gap-4 px-5 py-5">
        <form onSubmit={handleSubmit} className="flex flex-col gap-3">
          <input
            type="text"
            inputMode="url"
            value={url}
            onChange={(event) => setUrl(event.target.value)}
            placeholder="유튜브 링크를 붙여 넣어 주세요"
            className="w-full rounded-lg border border-line bg-background px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted focus:border-tomato focus:outline-none"
            disabled={isLoading}
          />
          <button
            type="submit"
            disabled={isLoading || !url.trim()}
            className="w-full rounded-lg bg-tomato px-4 py-2.5 text-sm font-semibold text-white transition-opacity disabled:opacity-40"
          >
            {isLoading ? `읽는 중... ${elapsedSeconds}초` : "레시피 읽기"}
          </button>
        </form>

        <div className="flex flex-1 flex-col gap-1.5">
          {durationSeconds !== null && (
            <p className="text-xs text-muted">
              걸린 시간: {durationSeconds.toFixed(1)}초
            </p>
          )}
          <pre className="min-h-[280px] flex-1 overflow-auto rounded-lg border border-line bg-placeholder p-3.5 text-xs leading-relaxed text-foreground whitespace-pre-wrap break-all">
            {result || "결과 JSON이 여기에 표시됩니다."}
          </pre>
        </div>
      </main>
    </div>
  );
}
