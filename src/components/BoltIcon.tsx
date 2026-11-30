/** 담기 한 번(하루 5번 중 하나)을 뜻하는 번개. */
export function BoltIcon({
  className = "h-[18px] w-[18px]",
  muted = false,
}: {
  className?: string;
  muted?: boolean;
}) {
  return (
    <svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg" className={className} aria-hidden="true">
      <path
        d="M13.5 2.5 5 13.2h5.6L9.8 21.5l8.7-11.2h-5.7l.7-7.8z"
        fill={muted ? "var(--hint)" : "#ffd54a"}
        stroke={muted ? "var(--hint)" : "#f2b705"}
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
    </svg>
  );
}
