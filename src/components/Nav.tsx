"use client";

import { useEffect, useState } from "react";
import { Logo } from "./Logo";
import { LINKS } from "@/lib/content";

export const Arrow = () => (
  <svg viewBox="0 0 16 16" fill="none" aria-hidden>
    <path d="M2 8h11M9 4l4 4-4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/** Fixed header over the film: the mark and one call to action, on a soft shadow so they read over the painting. */
export function Nav() {
  const [ready, setReady] = useState(false);
  const [solid, setSolid] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setReady(true), 2400);
    // past the film, give the header a dark backing so page text slides under it cleanly
    const f = () => {
      const film = document.querySelector<HTMLElement>(".film");
      setSolid(!!film && film.getBoundingClientRect().bottom < window.innerHeight * 0.6);
    };
    f();
    window.addEventListener("scroll", f, { passive: true });
    return () => { clearTimeout(t); window.removeEventListener("scroll", f); };
  }, []);
  return (
    <header className={`site-head fixed inset-x-0 top-0 z-30 transition-[opacity,background-color] duration-700 ease-[var(--ease)] ${ready ? "opacity-100" : "opacity-0"} ${solid ? "is-solid" : ""}`}>
      <div className="wrap flex h-[68px] items-center justify-between lg:h-[76px]">
        {/* a plain link back to the top (no router prefetch: the review copy is served from an unknown path) */}
        <a href="#" aria-label="O’WOW, back to the top" onClick={(e) => { e.preventDefault(); window.scrollTo({ top: 0 }); }}><Logo /></a>
        <a href={LINKS.founder} target="_blank" rel="noreferrer" className="btn btn-primary btn-sm">
          Talk to a founder <Arrow />
        </a>
      </div>
    </header>
  );
}
