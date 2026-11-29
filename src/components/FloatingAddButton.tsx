"use client";

interface FloatingAddButtonProps {
  onClick: () => void;
}

export function FloatingAddButton({ onClick }: FloatingAddButtonProps) {
  return (
    <div
      className="pointer-events-none fixed inset-x-0 bottom-0 z-20 mx-auto w-full max-w-[430px]"
      style={{
        paddingRight: "20px",
        paddingBottom: "calc(24px + env(safe-area-inset-bottom, 0px))",
      }}
    >
      <div className="flex justify-end">
        <button
          type="button"
          onClick={onClick}
          aria-label="새 레시피 담기"
          className="pointer-events-auto flex h-[60px] w-[60px] items-center justify-center rounded-full bg-point text-white shadow-[0_6px_18px_rgba(78,141,223,0.35)] transition-transform active:scale-95"
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            className="h-7 w-7"
            aria-hidden="true"
          >
            <path
              d="M12 5V19M5 12H19"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
          </svg>
        </button>
      </div>
    </div>
  );
}
