"use client";
/**
 * Where we capture, as a walk through an engraved hall: a temple front, a vaulted gallery where the six industry
 * plates stand on pedestals and turn to face you, then a domed rotunda where the robot arm stands in a shaft of light
 * and the camera tilts up with it into the oculus. The 3D (src/v8/hall) loads a little before the section is reached;
 * without WebGL2, or with reduced motion, the plain sideways row of plates (Places) is shown instead.
 * It is one stretch of the page's film (src/v8/flow.ts): How we work's plate lies on the hall's forecourt, the sheet
 * being the floor (ruled with the same grid). The hall's camera starts straight above it, where How we work's camera
 * left off, then tips up and comes down to the temple front, the plate sliding away under it. At the end it rises up
 * the shaft of light, turning, and through the oculus, whose sky opens onto the page's sheet: the last screen lies on
 * it, above, seen through the oculus until the camera is through.
 */
import { useEffect, useRef, useState } from "react";
import { INDUSTRIES, STATEMENT, CLOSING } from "@/lib/content";
import { usePin, clamp01, smooth } from "@/v8/progress";
import { T } from "@/v8/hall/timeline";
import type { Hall as HallWorld, HallOut } from "@/v8/hall/world";
import { chain, comp, core, endSheet, focal, handIn, handOut, inv, inv3, metEndSheet, mul3, overlap, sheet, simM } from "@/v8/flow";
import { Places } from "./Places";

const [title1, title2] = (() => { const i = INDUSTRIES.title.indexOf(",") + 1; return [INDUSTRIES.title.slice(0, i), INDUSTRIES.title.slice(i).trim()]; })();
const [close1, close2] = (() => { const i = CLOSING.indexOf(" to "); return [CLOSING.slice(0, i), CLOSING.slice(i + 1)]; })();
const window2 = (p: number, a: number, b: number, fade: number) => smooth(a - fade, a, p) * (1 - smooth(b, b + fade, p));
/**
 * How we work's plate on the forecourt: metres per plate unit, and where the camera first looks down (metres along the
 * hall's axis, in front of the temple). The plate lies so that the middle of the screen is on the axis there.
 */
const PLATE = { m: 0.0055, z: 36.5 };

export function Hall() {
  const [fallback, setFallback] = useState(false);
  const sec = useRef<HTMLElement>(null), cv = useRef<HTMLCanvasElement>(null);
  const intro = useRef<HTMLDivElement>(null), note = useRef<HTMLParagraphElement>(null);
  const caps = useRef<(HTMLElement | null)[]>([]), armTxt = useRef<HTMLDivElement>(null), domeTxt = useRef<HTMLDivElement>(null);
  const vig = useRef<HTMLDivElement>(null), shade = useRef<HTMLDivElement>(null);
  const world = useRef<HallWorld | null>(null), ptr = useRef({ x: 0, y: 0 });
  /** the first look down on the forecourt, where How we work leaves the camera */
  const top = useRef<{ x0: number; z0: number; h0: number; grid: [number, number, number, number]; off: [number, number]; F0: number[] } | null>(null);

  useEffect(() => {
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const gl = document.createElement("canvas").getContext("webgl2");
    if (still || !gl) { const r = requestAnimationFrame(() => setFallback(true)); return () => cancelAnimationFrame(r); }
    const el = sec.current;
    if (!el) return;
    let dead = false;
    const size = () => {
      const c = cv.current, w = world.current;
      if (!c || !w) return;
      const small = window.innerWidth < 760;
      w.resize(c.clientWidth, c.clientHeight, Math.min(window.devicePixelRatio || 1, small ? 1.5 : 1.75));
    };
    // build the hall a couple of screens before it is reached, and draw it once (hidden) so its first frame on screen
    // doesn't stall
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting || world.current) return;
      io.disconnect();
      import("@/v8/hall/world").then(({ createHall }) => {
        if (dead || !cv.current) return;
        try {
          world.current = createHall(cv.current, window.innerWidth < 760); size();
          world.current.render({ p: 0, time: 0, px: 0, py: 0, come: 1, go: 0 });
        } catch { setFallback(true); }
      });
    }, { rootMargin: "300% 0px" });
    io.observe(el);
    const move = (e: PointerEvent) => { ptr.current.x = (e.clientX / window.innerWidth) * 2 - 1; ptr.current.y = (e.clientY / window.innerHeight) * 2 - 1; };
    const resized = () => { size(); top.current = null; };
    window.addEventListener("resize", resized);
    window.addEventListener("pointermove", move, { passive: true });
    return () => {
      dead = true; io.disconnect();
      window.removeEventListener("resize", resized); window.removeEventListener("pointermove", move);
      world.current?.dispose(); world.current = null;
    };
  }, []);

  usePin(sec, (pAll, { rect, vh, vw }) => {
    const el = sec.current, c = cv.current;
    if (!el || !c) return;
    // the hand-overs: in from How we work (e3), out to the end (e4); p is the walk through the hall between them
    const e3 = handIn(el), e4 = handOut(el), next = el.nextElementSibling;
    const p = core(pAll, rect.height - vh, overlap(el), next ? overlap(next) : 0);
    const w = world.current;

    // How we work's camera, at its end, looks straight down on its plate: the hall's camera starts there, over the plate
    // lying on the forecourt, with the page's sheet as the floor (its grid where the page's was)
    const cw = c.clientWidth, ch = c.clientHeight;
    if (e3 < 1 || !top.current) {
      const Pq = chain.metPlate, SE = metEndSheet(cw, ch);
      if (Pq && SE) {
        const f0 = focal(ch), h0 = (f0 * PLATE.m) / Pq.s, x0 = 0, z0 = PLATE.z, a = f0 / h0;
        // floor (x, z) to the screen at that first look, and on to the sheet
        const F = { s: a, x: cw / 2 - a * x0, y: ch / 2 - a * z0 }, G = comp(inv(SE), F);
        const c0 = Math.cos(G.r ?? 0) * G.s, s0 = Math.sin(G.r ?? 0) * G.s;
        top.current = { x0, z0, h0, grid: [c0, -s0, s0, c0], off: [G.x, G.y], F0: simM(F) };
      }
    }
    const show = w && e3 > 0 && e4 < 1 ? 1 : 0;
    const come = e3;
    c.style.opacity = String(show);
    c.style.visibility = show ? "visible" : "hidden";
    let out: HallOut | null = null;
    if (w && show) {
      const T0 = top.current;
      out = w.render({ p, time: performance.now() / 1000, px: ptr.current.x, py: ptr.current.y, come, top: T0 ?? undefined, go: e4 });
      // How we work's plate, carried on the floor by this camera (its screen at rest to the screen now)
      chain.metM = e3 < 1 && T0 ? mul3(out.floor, inv3(T0.F0)) : null;
    } else chain.metM = null;
    // the page's vignette on the canvas while it stands in for the sheet; the hall's own shade once it is a room
    const vg = show * (1 - smooth(0.1, 0.6, come));
    if (vig.current) vig.current.style.opacity = vg.toFixed(3);
    if (shade.current) shade.current.style.opacity = (show * smooth(0.1, 0.6, come) * (1 - smooth(0.1, 0.5, e4))).toFixed(3);

    // the sheet: hidden while the hall covers it; going on, the last screen's sheet above, seen through the oculus
    chain.endM = out?.end ?? null;
    chain.endClip = out ? out.clip : null;
    if (show && e4 <= 0) sheet.show = false;
    if (e4 > 0 && out?.end) sheet.h = mul3(out.end, simM(endSheet(vw, vh)));

    const set = (el: HTMLElement | null, o: number, y = 0) => {
      if (!el) return;
      el.style.opacity = o.toFixed(3);
      el.style.transform = `translate3d(0,${y.toFixed(1)}px,0)`;
      el.style.visibility = o > 0.002 ? "visible" : "hidden";
    };
    const after = smooth(T.intro[1] - 0.025, T.intro[1] + 0.02, p);
    set(intro.current, smooth(0.7, 1, e3) * (1 - after), -after * 50);
    caps.current.forEach((cp, i) => {
      const d = p - T.frames[i];
      set(cp, window2(p, T.frames[i] - T.frameHalf + 0.012, T.frames[i] + T.frameHalf - 0.012, 0.018) * clamp01(come * 4 - 3), -d * 500);
    });
    set(note.current, window2(p, T.frames[0] - 0.03, T.frames[5] + 0.03, 0.02));
    set(armTxt.current, window2(p, T.arm[0] + 0.02, T.arm[1] + 0.03, 0.025), (1 - smooth(T.arm[0], T.arm[0] + 0.05, p)) * 30);
    set(domeTxt.current, smooth(T.dome[0] + 0.01, T.dome[0] + 0.06, p) * (1 - smooth(0, 0.25, e4)), (1 - smooth(T.dome[0], T.dome[0] + 0.07, p)) * 30 - e4 * 60);
  });

  if (fallback) return <Places />;

  return (
    <section ref={sec} id="industries" className="hall" aria-labelledby="hall-title">
      <div className="hall-pin">
        <canvas ref={cv} className="hall-cv" aria-hidden />
        <div ref={vig} className="hall-vig" aria-hidden />
        <div ref={shade} className="hall-shade" aria-hidden />
        <div ref={intro} className="hall-intro hall-txt">
          <p className="film-kicker">{INDUSTRIES.kicker}</p>
          <h2 id="hall-title" className="hall-title">{title1}<em>{title2}</em></h2>
        </div>
        {INDUSTRIES.list.map((it, i) => (
          <article key={it.n} ref={(el) => { caps.current[i] = el; }} className={`hall-cap hall-txt ${i % 2 === 0 ? "is-r" : "is-l"}`}>
            <p className="label">{it.n} / 06</p>
            <h3>{it.name}</h3>
            <p className="hall-line">{it.line}</p>
            <p className="label hall-tasks">{it.tasks.join(" · ")}</p>
          </article>
        ))}
        <p ref={note} className="label hall-note hall-txt">Illustrations</p>
        <div ref={armTxt} className="hall-arm hall-txt">
          <p className="hall-armline">{STATEMENT.notes[1]}</p>
        </div>
        <div ref={domeTxt} className="hall-dome hall-txt">
          <p className="hall-close">{close1}<em>{close2}</em></p>
        </div>
      </div>
    </section>
  );
}
