export function Logo({ size = 76 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 76 76" aria-hidden="true">
      <rect width="76" height="76" rx="18" fill="#2c1633" />
      <ellipse cx="38" cy="58" rx="22" ry="8" fill="#c75a41" />
      <ellipse cx="38" cy="45" rx="17" ry="7" fill="#d8a240" />
      <ellipse cx="38" cy="33" rx="12" ry="6" fill="#5b82ab" />
      <path d="M38 19l6 5-6 5-6-5Z" fill="#43d9d2" />
    </svg>
  )
}
