"use client";

import { useAuth } from "@/components/AnonymousAuthProvider";

/**
 * 위 띠 오른쪽 계정 버튼. 구글 계정을 아직 연결하지 않은 사람에게는 "로그인"을 글자로 보여 주고,
 * 연결한 사람에게는 사람 아이콘만 둔다. 둘 다 누르면 계정 창이 열린다.
 */
export function AccountButton({ onClick }: { onClick: () => void }) {
  const { user, isAnonymous } = useAuth();
  const isConnectedGoogle = Boolean(user && !isAnonymous);

  if (!isConnectedGoogle) {
    return (
      <button
        type="button"
        onClick={onClick}
        className="flex h-9 items-center rounded-full bg-point px-3.5 text-[14px] font-semibold text-white active:opacity-80"
      >
        로그인
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label="계정"
      className="flex h-10 w-10 items-center justify-center rounded-full text-foreground active:bg-surface"
    >
      <svg viewBox="0 0 24 24" fill="none" className="h-[22px] w-[22px]" aria-hidden="true">
        <circle cx="12" cy="8.5" r="3.5" stroke="currentColor" strokeWidth="1.8" />
        <path
          d="M5.5 19C6.8 15.9 9.2 14.5 12 14.5C14.8 14.5 17.2 15.9 18.5 19"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
      </svg>
    </button>
  );
}
