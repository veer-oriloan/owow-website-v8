/**
 * O'WOW logo: a ring broken at the top right by a "W" whose final stroke rises
 * like a tick and exits the circle. Vector redraw of the supplied mark; swap
 * in the original SVG file when available.
 */
export function LogoMark({ size = 24, className = "" }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden>
      {/* ring, open where the tick breaks out (top right) */}
      <path
        d="M19.1 5.6 A9.6 9.6 0 1 0 21.4 10.6"
        stroke="currentColor"
        strokeWidth="2.3"
        strokeLinecap="round"
      />
      {/* W: down, up, down, then a long rising tick */}
      <path
        d="M6.4 9.3 L9.4 16.6 L12.2 10.8 L14.9 16.6 L21.6 3.4"
        stroke="currentColor"
        strokeWidth="2.3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function Logo({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 ${className}`} aria-label="O'WOW">
      <LogoMark size={24} />
      <span className="text-[17px] font-semibold tracking-[-0.02em]">O&rsquo;WOW</span>
    </span>
  );
}
