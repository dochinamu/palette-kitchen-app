"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/components/AnonymousAuthProvider";
import { useImportJobs } from "@/components/ImportJobsProvider";
import { getSupabaseAccessToken } from "@/lib/supabase";

interface Quota {
  unlimited: boolean;
  limit: number;
  remaining: number;
}

/** ReciMe의 "4 left"처럼 오늘 남은 담기 횟수를 보여 준다. 눌러야 짧은 설명이 뜬다. */
export function RemainingImportsBadge() {
  const { user, isReady } = useAuth();
  const userId = user?.id ?? null;
  const { recipesRevision, importJob } = useImportJobs();
  const importStatus = importJob?.status ?? null;
  const [quota, setQuota] = useState<Quota | null>(null);
  const [isHintOpen, setIsHintOpen] = useState(false);

  useEffect(() => {
    if (!isReady || !userId) {
      return;
    }
    let active = true;
    void (async () => {
      try {
        const token = await getSupabaseAccessToken();
        if (!token) {
          return;
        }
        const response = await fetch("/api/imports/remaining", {
          headers: { Authorization: `Bearer ${token}` },
          cache: "no-store",
        });
        if (!response.ok) {
          return;
        }
        const data = (await response.json()) as Quota;
        if (active) {
          setQuota(data);
        }
      } catch {
        // 못 가져오면 그냥 안 보여 준다.
      }
    })();
    return () => {
      active = false;
    };
  }, [isReady, userId, recipesRevision, importStatus]);

  useEffect(() => {
    if (!isHintOpen) {
      return;
    }
    const timer = window.setTimeout(() => setIsHintOpen(false), 3000);
    return () => window.clearTimeout(timer);
  }, [isHintOpen]);

  if (!quota || quota.unlimited) {
    return null;
  }

  const isEmpty = quota.remaining === 0;

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setIsHintOpen((open) => !open)}
        aria-label={`오늘 담기 ${quota.remaining}번 남음`}
        className="flex h-10 items-center gap-1.5 rounded-full border border-line bg-background pr-3.5 pl-3 active:bg-surface"
      >
        <svg
          viewBox="0 0 24 24"
          xmlns="http://www.w3.org/2000/svg"
          className="h-[18px] w-[18px]"
          aria-hidden="true"
        >
          <path
            d="M13.5 2.5 5 13.2h5.6L9.8 21.5l8.7-11.2h-5.7l.7-7.8z"
            fill={isEmpty ? "var(--hint)" : "#ffd54a"}
            stroke={isEmpty ? "var(--hint)" : "#f2b705"}
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
        </svg>
        <span
          className={`text-[16px] font-medium tracking-[-0.01em] ${
            isEmpty ? "text-muted" : "text-foreground"
          }`}
        >
          {quota.remaining}번 남음
        </span>
      </button>
      {isHintOpen && (
        <div className="absolute top-full right-0 z-30 mt-2 w-max max-w-[240px] rounded-xl bg-foreground px-3.5 py-2.5 text-[13px] leading-snug break-keep text-white shadow-lg">
          {isEmpty
            ? "오늘은 다 썼어요. 자정에 다시 5번이 채워져요."
            : `레시피는 하루에 ${quota.limit}번 담을 수 있어요. 자정에 다시 채워져요.`}
        </div>
      )}
    </div>
  );
}
