/** Recall's own mark: a magnifying glass with a small barbell inside. */
export function Logo({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" class="logo">
      <defs>
        <linearGradient id="lg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="var(--accent)" />
          <stop offset="1" stop-color="var(--accent-2)" />
        </linearGradient>
      </defs>
      <circle cx="13.5" cy="13.5" r="9.5" fill="none" stroke="url(#lg)" stroke-width="3" />
      <path d="M20.5 20.5 L28 28" stroke="url(#lg)" stroke-width="3.4" stroke-linecap="round" />
      <rect x="8" y="12.6" width="11" height="1.8" rx="0.9" fill="var(--text)" />
      <rect x="8.4" y="10" width="2" height="7" rx="1" fill="var(--text)" />
      <rect x="16.6" y="10" width="2" height="7" rx="1" fill="var(--text)" />
    </svg>
  );
}
