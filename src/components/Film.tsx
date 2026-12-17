"use client";

/**
 * The scroll film. A tall section; scrolling through it plays the film (src/v8/scenes.ts) drawn by src/v8/film.ts on a
 * full-screen stage, with the words laid over it here. Smooth scrolling by Lenis.
 * The stage stays fixed behind the whole page: once the film is over, its renderer draws only the drafting sheet, as
 * the page's camera sees it (src/v8/flow.ts), so the page runs on as one sheet. The film's last stretch is the
 * hand-over to One capture: its last frame holds still and the page's camera lifts off it, tips forward and swings
 * round to where One capture lies on the sheet; the frame, its trace and its words are drawn through that camera.
 */
import Lenis from "lenis";
import { useEffect, useRef, useState } from "react";
import { asset } from "@/lib/asset";
import { HERO, LINKS, STATEMENT, CLOSING, PROCESS } from "@/lib/content";
import { Film as Renderer } from "@/v8/film";
import { type Assets, type Frame, U, INTRO, FIRST, LATER, TRACE, clamp01, frame, lastCam, seg } from "@/v8/scenes";
import type { Camera } from "@/v8/film";
import { type M3, onFrame, ORDER, sheet, chain, handOut, t1View, viewM, simM, mul3, inv3, m3d, devM } from "@/v8/flow";

// When each bone of the trace starts drawing (0..1 of the capture scene): the body first, then both hands together.
const BODY_BONES = TRACE.bodyBones, DRAW = 0.07;
/** drawing units to millimetres for the gap's dimension line (an index finger is about 120 units long) */
const MM = 0.67;
const BONE_AT = TRACE.bones.map((_, i) =>
  i < BODY_BONES ? 0.06 + (i / BODY_BONES) * 0.3 : 0.38 + (((i - BODY_BONES) % 23) / 23) * 0.4);
// ... and when each point lights up: as soon as a bone leaves it or reaches it
const POINT_AT = Array.from({ length: TRACE.count }, (_, n) => Math.min(
  n === 0 ? 0.02 : 1,
  ...TRACE.bones.flatMap(([a, b], i) => (a === n ? [BONE_AT[i]] : b === n ? [BONE_AT[i] + DRAW] : [])),
));
const LABEL_AT = [0.03, 0.3, 0.8];
const [CLOSE_A, CLOSE_B] = ["From demonstration", "to deployment."];
const words = STATEMENT.text.split(" ");
const STRESS = words.length - 4; // "the states that matter." in the serif

type Dev = { pin?: { u?: number; introT?: number; t?: number } };

export function Film() {
  const section = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const ui = useRef<HTMLDivElement>(null);
  const handSvg = useRef<SVGSVGElement>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const sec = section.current!, cv = canvas.current!, box = ui.current!, svg = handSvg.current!;
    // the film always starts from its first frame, even after a reload
    if ("scrollRestoration" in history) history.scrollRestoration = "manual";
    if (!location.hash) window.scrollTo(0, 0);
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const fine = window.matchMedia("(pointer: fine)").matches;
    let film: Renderer;
    try { film = new Renderer(cv); } catch (e) {
      console.error(e);
      queueMicrotask(() => setFailed(true)); // no WebGL2: show the painting as a still picture
      return;
    }

    const small = Math.min(window.innerWidth, window.innerHeight) < 700;
    const src = (id: string) => asset(`/v8/${id}${small ? "-sm" : ""}.webp`);
    const A: Assets = {};
    let ready = false, start = 0, introT = 0, last = performance.now(), gone = false;
    const get = (id: string) => film.load(src(id)).then((t) => { if (!gone) A[id] = t; });
    // the opening first; the later scenes' pictures follow while the intro plays (a piece not yet loaded is
    // simply left out of its scene)
    Promise.all(FIRST.map(get))
      .then(() => {
        ready = true; start = performance.now(); sec.dataset.ready = "true";
        return Promise.all(LATER.map(get));
      })
      .then(() => { sec.dataset.loaded = "true"; })
      .catch((e) => { console.error(e); if (!ready) setFailed(true); });

    let dpr = 1, sheetKey = "";
    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, window.innerWidth < 900 ? 1.5 : 2);
      film.resize(cv.clientWidth, cv.clientHeight, dpr);
      sheetKey = "";
    };
    resize();
    window.addEventListener("resize", resize);

    const lenis = still ? null : new Lenis({ lerp: 0.085, wheelMultiplier: 0.9 });
    if (process.env.NODE_ENV !== "production") (window as unknown as { __lenis?: Lenis | null }).__lenis = lenis; // for local scroll tests
    const mouse: [number, number] = [0, 0], want: [number, number] = [0, 0];
    const onMove = (e: PointerEvent) => {
      if (!fine || still) return;
      want[0] = (e.clientX / window.innerWidth) * 2 - 1;
      want[1] = (e.clientY / window.innerHeight) * 2 - 1;
    };
    window.addEventListener("pointermove", onMove);

    const el = <T extends Element>(s: string) => box.querySelector<T>(s)!;
    const hero = el<HTMLElement>("[data-hero]"), hint = el<HTMLElement>("[data-hint]");
    const wA = el<HTMLElement>("[data-word-a]"), wB = el<HTMLElement>("[data-word-b]");
    const stmt = el<HTMLElement>("[data-statement]"), stmtWords = [...stmt.querySelectorAll<HTMLElement>("[data-w]")];
    const cap = el<HTMLElement>("[data-capture]");
    const tr = svg.querySelector<SVGGElement>(".film-trace")!;
    const bonePaths = [...tr.querySelectorAll<SVGLineElement>("line")], dots = [...tr.querySelectorAll<SVGCircleElement>("circle")];
    const tags = [...svg.querySelectorAll<SVGGElement>("[data-tag]")];
    const notes = svg.querySelector<SVGGElement>("[data-notes]")!;
    const nl = (k: string) => notes.querySelector<SVGElement>(`[data-n="${k}"]`)!;
    const [extA, extB, dim, tickA, tickB, dimT] = ["ext-a", "ext-b", "dim", "tick-a", "tick-b", "dim-t"].map(nl);
    const [callH, callR] = ["call-h", "call-r"].map(nl);
    const setLine = (l: SVGElement, x1: number, y1: number, x2: number, y2: number) => {
      l.setAttribute("x1", x1.toFixed(1)); l.setAttribute("y1", y1.toFixed(1));
      l.setAttribute("x2", x2.toFixed(1)); l.setAttribute("y2", y2.toFixed(1));
    };
    // a callout: a dot on the drawing, a leader up and out, a label at its end (flipped when it would leave the screen)
    const callout = (g: SVGElement, [ax, ay]: number[], dir: number) => {
      const vw = cv.clientWidth, text = g.querySelector("text")!, w = (text as SVGTextElement).getComputedTextLength();
      let d = dir;
      if (d > 0 && ax + 36 + 120 + w > vw - 8) d = -1;
      if (d < 0 && ax - 36 - 120 - w < 8) d = 1;
      const ex = ax + d * 36, ey = ay - 56, tx = ex + d * 120;
      g.querySelector("circle")!.setAttribute("cx", ax.toFixed(1)); g.querySelector("circle")!.setAttribute("cy", ay.toFixed(1));
      g.querySelector("polyline")!.setAttribute("points", `${ax.toFixed(1)},${ay.toFixed(1)} ${ex.toFixed(1)},${ey.toFixed(1)} ${tx.toFixed(1)},${ey.toFixed(1)}`);
      text.setAttribute("x", (tx + d * 8).toFixed(1)); text.setAttribute("y", (ey + 4).toFixed(1));
      text.setAttribute("text-anchor", d > 0 ? "start" : "end");
    };

    const px = (q: [number, number], depth: number, cam: Camera): [number, number] => {
      const [x, y] = film.at(q[0], q[1], depth, cam, mouse);
      return [x / dpr, y / dpr];
    };
    const paint = (f: Frame, u: number) => {
      const s = f.ui;
      hero.style.opacity = String(s.hero);
      hero.style.transform = `translate3d(0, ${(-s.heroLift * 60).toFixed(1)}px, 0)`;
      hero.style.visibility = s.hero > 0.01 ? "visible" : "hidden";
      hint.style.opacity = String(s.hint);
      const spread = s.wordsSpread * s.wordsSpread;
      wA.style.opacity = wB.style.opacity = String(s.words);
      wA.style.transform = `translate3d(${(-(1 - Math.min(1, s.words * 2)) * 60 - spread * 600).toFixed(1)}px, 0, 0)`;
      wB.style.transform = `translate3d(${((1 - Math.min(1, s.words * 2)) * 60 + spread * 600).toFixed(1)}px, 0, 0)`;
      stmt.style.opacity = String(s.statement);
      stmt.style.visibility = s.statement > 0.01 ? "visible" : "hidden";
      const n = stmtWords.length;
      stmtWords.forEach((w, i) => { w.style.opacity = String(0.14 + 0.86 * clamp01(s.statementP * (n + 3) - i)); });
      cap.style.opacity = String(s.capture);
      cap.style.visibility = s.capture > 0.01 ? "visible" : "hidden";

      // the opening's drawing notes: the gap measured between fingertip and gripper, a callout on each arm
      const N = f.notes;
      notes.style.opacity = N ? N.a.toFixed(3) : "0";
      if (N) {
        const P = (q: [number, number]) => film.at(q[0], q[1], N.depth, N.cam, mouse).map((v) => v / dpr);
        const [hx, hy] = P(N.hTip), [rx, ry] = P(N.rTip);
        const y = Math.min(hy, ry) - 44;
        setLine(extA, hx, hy - 10, hx, y - 8); setLine(extB, rx, ry - 10, rx, y - 8);
        setLine(dim, hx - 14, y, rx + 14, y);
        setLine(tickA, hx - 4, y + 4, hx + 4, y - 4); setLine(tickB, rx - 4, y + 4, rx + 4, y - 4);
        dimT.setAttribute("x", ((hx + rx) / 2).toFixed(1)); dimT.setAttribute("y", (y - 9).toFixed(1));
        dimT.textContent = `${Math.max(0, Math.round(N.gap * MM))} mm`;
        callout(callH, P(N.hand), -1);
        callout(callR, P(N.robot), -1);
      }

      // the technician, traced as data: head camera, body, both hands (in the hand-over it lies on the sheet with him)
      const tv = seg(u, [4.05, 4.35]);
      const show = f.trace && tv > 0.01;
      svg.style.setProperty("--trace", show ? tv.toFixed(3) : "0");
      if (show && f.trace) {
        const T = f.trace, P = s.captureP;
        const pts = T.pts.map(([x, y]) => px([x, y], T.depth, T.cam));
        TRACE.bones.forEach(([a, b], i) => {
          const k = clamp01((P - BONE_AT[i]) / DRAW);
          const L = bonePaths[i];
          L.setAttribute("x1", pts[a][0].toFixed(1)); L.setAttribute("y1", pts[a][1].toFixed(1));
          L.setAttribute("x2", (pts[a][0] + (pts[b][0] - pts[a][0]) * k).toFixed(1));
          L.setAttribute("y2", (pts[a][1] + (pts[b][1] - pts[a][1]) * k).toFixed(1));
          L.style.opacity = k > 0 ? "1" : "0";
        });
        dots.forEach((c, i) => {
          c.setAttribute("cx", pts[i][0].toFixed(1)); c.setAttribute("cy", pts[i][1].toFixed(1));
          c.style.opacity = P >= POINT_AT[i] ? "1" : "0";
        });
        const vw = cv.clientWidth;
        TRACE.labels.forEach((l, i) => {
          const [px, py] = pts[l.at];
          // a label meant to sit left of its point: on a phone, first try its short form, then go above the point
          const text = tags[i].querySelector("text")!;
          if (text.textContent !== l.text) text.textContent = l.text;
          let w = tags[i].getBBox().width;
          if (l.end && l.short && px + l.dx - w < 8) { text.textContent = l.short; w = tags[i].getBBox().width; }
          const flip = l.end && px + l.dx - w < 8;
          const x = Math.max(8, Math.min(flip ? px + 12 : px + l.dx - (l.end ? w : 0), vw - w - 8));
          const y = flip ? py - 16 : py + l.dy;
          tags[i].setAttribute("transform", `translate(${x.toFixed(1)} ${y.toFixed(1)})`);
          tags[i].style.opacity = String(clamp01((P - LABEL_AT[i]) * 8));
        });
      }
    };

    // where the film leaves the page's camera: on its last frame (sheet to screen, CSS pixels)
    const tall = () => cv.clientHeight > cv.clientWidth;
    const setEnd = () => { chain.filmEnd = film.sheetOf(lastCam(tall()), dpr); };
    setEnd();
    window.addEventListener("resize", setEnd);
    let over = false, moved = "";
    const offScroll = lenis ? onFrame(ORDER.scroll, (now) => lenis.raf(now)) : () => {};
    // every frame starts with the sheet showing; a section that covers it says otherwise
    const offReset = onFrame(ORDER.reset, () => { sheet.show = true; });
    const offFilm = onFrame(ORDER.sheet, (now) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const r = sec.getBoundingClientRect();
      let u = Math.max(0, -r.top / window.innerHeight);
      const h1 = handOut(sec);
      // past the film: only its sheet, as the page's camera sees it
      const done = h1 >= 1 || u >= U.end;
      if (done !== over) { over = done; box.style.display = svg.style.display = done ? "none" : ""; }
      if (done) {
        const H = sheet.h ?? (chain.filmEnd ? simM(chain.filmEnd) : null);
        if (!sheet.show || !H) return;
        const key = H.map((v) => v.toPrecision(7)).join(" ");
        if (key !== sheetKey) { film.renderSheet(H, dpr); sheetKey = key; }
        return;
      }
      sheetKey = "";
      if (!ready) return;
      u = Math.min(u, U.end);
      // scrolling before the intro is over hurries it along
      introT += dt * (u > 0.03 && introT < INTRO.done ? 4 : 1);
      let t = (now - start) / 1000, iT = introT;
      const pin = process.env.NODE_ENV !== "production" ? (window as unknown as { __film7?: Dev }).__film7?.pin : undefined;
      if (pin) { u = pin.u ?? u; iT = pin.introT ?? iT; t = pin.t ?? t; }
      // the mouse lets go of the drawing as the hand-over starts: the frame lies still on the sheet for the camera
      const still1 = 1 - clamp01(h1 * 4);
      mouse[0] += (want[0] * still1 - mouse[0]) * Math.min(1, dt * 3);
      mouse[1] += (want[1] * still1 - mouse[1]) * Math.min(1, dt * 3);
      const f = frame(A, t, iT, u, still, tall(), h1);
      // the hand-over: the page's camera moves off this frame (the frame at rest to the screen now, CSS pixels)
      let M: M3 | null = null;
      const V = h1 > 0 && chain.filmEnd ? t1View(h1, cv.clientWidth, cv.clientHeight) : null;
      if (V && chain.filmEnd) M = mul3(viewM(V, cv.clientWidth, cv.clientHeight), inv3(simM(chain.filmEnd)));
      film.render(f.a, f.camA, f.b, f.camB, f.fx, mouse, t, M ? devM(M, dpr) : null);
      paint(f, u);
      const tf = M ? m3d(M) : "none";
      if (tf !== moved) { moved = tf; box.style.transform = svg.style.transform = tf; }
    });
    if (process.env.NODE_ENV !== "production") (window as unknown as { __film7: Dev & { film: Renderer } }).__film7 = { film };

    return () => {
      gone = true;
      offScroll(); offFilm(); offReset();
      window.removeEventListener("resize", resize);
      window.removeEventListener("resize", setEnd);
      window.removeEventListener("pointermove", onMove);
      lenis?.destroy();
      film.dispose();
    };
  }, []);

  return (
    <section ref={section} className={failed ? "film is-failed" : "film"} style={{ height: `${(U.end + 1) * 100}svh` }} aria-label="O’WOW">
      <div className="film-stage">
        <canvas ref={canvas} className="film-canvas" aria-hidden />
        {failed ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={asset("/v8/hero.webp")} alt="" className="absolute inset-0 h-full w-full object-contain" />
        ) : null}

        <svg ref={handSvg} className="film-hand" aria-hidden>
          <g className="film-trace">
            {TRACE.bones.map((_, i) => <line key={i} className={i < BODY_BONES ? "is-body" : undefined} />)}
            {Array.from({ length: TRACE.count }, (_, i) => (
              <circle key={i} r={TRACE.rings.includes(i) ? 19 : i < TRACE.body ? 4.2 : 2.6} className={TRACE.rings.includes(i) ? "is-ring" : undefined} />
            ))}
            {TRACE.labels.map((l) => (
              <g key={l.text} data-tag>
                <text x="0" y="0">{l.text}</text>
              </g>
            ))}
          </g>
          <g data-notes className="film-notes">
            <line data-n="ext-a" /><line data-n="ext-b" /><line data-n="dim" />
            <line data-n="tick-a" className="is-tick" /><line data-n="tick-b" className="is-tick" />
            <text data-n="dim-t" textAnchor="middle" className="is-dim">0 mm</text>
            <g data-n="call-h"><polyline /><circle r="3" /><text>Human · demonstration</text></g>
            <g data-n="call-r"><polyline /><circle r="3" /><text>Robot · deployment</text></g>
          </g>
        </svg>

        <div ref={ui} className="film-ui">
          <div data-hero className="film-hero">
            <div>
              <p className="film-kicker">{HERO.kicker}</p>
              <h1 className="film-h1">{HERO.title}</h1>
            </div>
            <div className="film-hero-side">
              <p className="film-lede">{HERO.body}</p>
              <div className="film-ctas">
                <a href={LINKS.founder} target="_blank" rel="noreferrer" className="film-btn">{HERO.primary}</a>
                <a href={LINKS.partner} target="_blank" rel="noreferrer" className="film-link">{HERO.secondary}</a>
              </div>
            </div>
          </div>

          <p data-hint className="film-hint" aria-hidden>Scroll</p>

          <p className="film-words" aria-label={CLOSING}>
            <span data-word-a className="film-word-a">{CLOSE_A}</span>
            <span data-word-b className="film-word-b">{CLOSE_B}</span>
          </p>

          <div data-statement className="film-statement">
            <p className="film-kicker">{STATEMENT.kicker}</p>
            <p className="film-statement-text">
              {words.map((w, i) => (
                <span key={i} data-w className={i >= STRESS ? "film-serif" : undefined}>{w} </span>
              ))}
            </p>
          </div>

          <div data-capture className="film-capture">
            <p className="film-kicker">{PROCESS.steps[2].title}</p>
            <h2 className="film-h2">Real people doing <span className="film-serif">real work.</span></h2>
            <p className="film-lede">{PROCESS.steps[2].body} {PROCESS.steps[3].body}</p>
          </div>
        </div>
      </div>
    </section>
  );
}
