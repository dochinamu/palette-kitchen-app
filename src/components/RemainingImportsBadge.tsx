"use client";

import { useEffect, useState } from "react";
import { BoltIcon } from "@/components/BoltIcon";
import {
  IMPORT_EXHAUSTED_MESSAGE,
  useImportQuota,
} from "@/components/ImportQuotaProvider";

/** ReciMe의 "4 left"처럼 오늘 남은 담기 횟수를 보여 준다. 눌러야 짧은 설명이 뜬다. */
export function RemainingImportsBadge() {
  const { quota, isExhausted } = useImportQuota();
  const [isHintOpen, setIsHintOpen] = useState(false);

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

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setIsHintOpen((open) => !open)}
        aria-label={`오늘 담기 ${quota.remaining}번 남았어요`}
        className="flex h-10 items-center gap-1.5 rounded-full border border-line bg-background pr-3.5 pl-3 active:bg-surface"
      >
        <BoltIcon muted={isExhausted} />
        <span
          className={`text-[16px] font-medium tracking-[-0.01em] ${
            isExhausted ? "text-muted" : "text-foreground"
          }`}
        >
          담기 {quota.remaining}번
        </span>
      </button>
      {isHintOpen && (
        <div className="absolute top-full right-0 z-30 mt-2 w-max max-w-[240px] rounded-xl bg-foreground px-3.5 py-2.5 text-[13px] leading-snug break-keep text-white shadow-lg">
          {isExhausted
            ? IMPORT_EXHAUSTED_MESSAGE
            : `번개 붙은 버튼으로 레시피를 담으면 하나씩 써요. 하루 ${quota.limit}번, 자정에 다시 채워져요.`}
        </div>
      )}
    </div>
  );
}
