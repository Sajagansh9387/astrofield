/** AstroField mark: a planet on an inclined orbit with a guide star. */
export function BrandMark({ size = 28, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" className={className} aria-hidden>
      <circle cx="16" cy="16" r="6.5" fill="none" stroke="var(--c-accent)" strokeWidth="2" />
      <ellipse cx="16" cy="16" rx="13.5" ry="5" fill="none" stroke="var(--c-text)" strokeWidth="1.4" opacity="0.75" transform="rotate(-24 16 16)" />
      <circle cx="27.2" cy="9.6" r="1.9" fill="var(--c-amber)" />
      <path d="M6 5.5v3M4.5 7h3" stroke="var(--c-text)" strokeWidth="1.2" strokeLinecap="round" opacity="0.8" />
    </svg>
  )
}
