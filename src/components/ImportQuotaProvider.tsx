"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { useAuth } from "@/components/AnonymousAuthProvider";
import { useImportJobs } from "@/components/ImportJobsProvider";
import { getSupabaseAccessToken } from "@/lib/supabase";

export interface ImportQuota {
  unlimited: boolean;
  limit: number;
  remaining: number;
}

interface ImportQuotaValue {
  quota: ImportQuota | null;
  /** 오늘 담기를 다 써서 번개 붙은 버튼을 막아야 하면 true. 모르면 false. */
  isExhausted: boolean;
}

const ImportQuotaContext = createContext<ImportQuotaValue>({
  quota: null,
  isExhausted: false,
});

export const IMPORT_EXHAUSTED_MESSAGE = "오늘은 다 썼어요. 자정에 다시 5번이 채워져요.";

/** 오늘 남은 담기 횟수를 한 곳에서 가져와 위 띠 알약과 번개 붙은 버튼이 같이 쓴다. */
export function ImportQuotaProvider({ children }: { children: ReactNode }) {
  const { user, isReady } = useAuth();
  const userId = user?.id ?? null;
  const { recipesRevision, importJob, courseCardJobs } = useImportJobs();
  const importStatus = importJob?.status ?? null;
  const savedCardCount = Object.values(courseCardJobs).filter(
    (job) => job.status === "saved",
  ).length;
  const [quota, setQuota] = useState<ImportQuota | null>(null);

  const load = useCallback(async () => {
    try {
      const token = await getSupabaseAccessToken();
      if (!token) {
        return null;
      }
      const response = await fetch("/api/imports/remaining", {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      });
      if (!response.ok) {
        return null;
      }
      return (await response.json()) as ImportQuota;
    } catch {
      return null;
    }
  }, []);

  useEffect(() => {
    if (!isReady || !userId) {
      return;
    }
    let active = true;
    void load().then((next) => {
      if (active && next) {
        setQuota(next);
      }
    });
    return () => {
      active = false;
    };
  }, [isReady, userId, recipesRevision, importStatus, savedCardCount, load]);

  const isExhausted = Boolean(quota && !quota.unlimited && quota.remaining <= 0);

  return (
    <ImportQuotaContext.Provider value={{ quota, isExhausted }}>
      {children}
    </ImportQuotaContext.Provider>
  );
}

export function useImportQuota() {
  return useContext(ImportQuotaContext);
}
