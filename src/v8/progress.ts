"use client";
/**
 * Scroll progress for the pinned sections after the film. Each section is taller than the screen and holds a sticky
 * inner screen; its progress runs 0 -> 1 while that inner screen is pinned. Work runs only while the section is on
 * screen, once per animation frame on the page's one clock (src/v8/flow.ts), writing styles directly (no React
 * re-renders).
 */
import { useEffect, useRef, type RefObject } from "react";
import { onFrame, ORDER } from "./flow";

export const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
export const seg = (v: number, [a, b]: readonly [number, number]) => clamp01((v - a) / (b - a));
export const inOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
export const outCubic = (t: number) => 1 - (1 - t) ** 3;
export const smooth = (a: number, b: number, v: number) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export type Tick = (p: number, info: { still: boolean; rect: DOMRect; vw: number; vh: number }) => void;

/**
 * Calls tick(p) every frame while the section is near the screen. p: 0 when the section's top reaches the top of the
 * screen, 1 when its bottom reaches the bottom. With reduced motion, p is always 1 (everything shown, nothing moves).
 * onResize runs once at start and whenever the window size changes, before the next tick. order: when in the frame
 * it runs (src/v8/flow.ts ORDER).
 */
export function usePin(ref: RefObject<HTMLElement | null>, tick: Tick, onResize?: () => void, order: number = ORDER.section) {
  const t = useRef(tick), r = useRef(onResize);
  useEffect(() => { t.current = tick; r.current = onResize; });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let on = false, dirty = true;
    r.current?.();
    const off = onFrame(order, () => {
      if (!on) return;
      if (dirty) { dirty = false; r.current?.(); }
      const rect = el.getBoundingClientRect(), vh = window.innerHeight, span = rect.height - vh;
      const p = still ? 1 : span > 1 ? clamp01(-rect.top / span) : clamp01((vh - rect.top) / (vh + rect.height));
      t.current(p, { still, rect, vw: window.innerWidth, vh });
    });
    const io = new IntersectionObserver(([e]) => { on = e.isIntersecting; }, { rootMargin: "25% 0px" });
    io.observe(el);
    const resize = () => { dirty = true; };
    window.addEventListener("resize", resize);
    return () => { io.disconnect(); off(); window.removeEventListener("resize", resize); };
  }, [ref, order]);
}
