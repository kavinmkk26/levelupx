export function BrandMark({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5 select-none">
      <svg
        width={compact ? 24 : 28}
        height={compact ? 24 : 28}
        viewBox="0 0 28 28"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="shrink-0"
        aria-hidden="true"
      >
        <rect
          x="1"
          y="1"
          width="26"
          height="26"
          rx="6"
          fill="#0D131B"
          stroke="rgba(0,229,255,0.45)"
          strokeWidth="1.25"
        />
        <path
          d="M8.5 19.5V12.5H13V8.5H19.5"
          stroke="#00E5FF"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M16.5 8.5H19.5V11.5"
          stroke="#67F5FF"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <span className="font-display font-bold tracking-[0.06em] text-[#F4FAFC] text-[15px] whitespace-nowrap">
        LEVEL UP
      </span>
    </div>
  );
}
