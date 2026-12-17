"use client";
/**
 * How we work: one engraved plate of five figures, joined by a drawn line that loops back on itself (the work never
 * stops at deployment: evaluation sends it round again). While the section is pinned, a camera flies over the plate:
 * it starts on the whole plate, dives into Fig. 1, follows the line as it is drawn from figure to figure, and pulls
 * back at the end to show the loop closed. Each figure develops from a faint ghost as the camera reaches it, with a few
 * callouts pointing at what it shows. The five steps are listed beside it, the current one open.
 * It is one stretch of the page's film (src/v8/flow.ts): it starts while One capture is still pinned under it, whose
 * technician, set aside, becomes Fig. 3 here as the page's camera pulls back and up to the whole plate; the drafting
 * sheet moves with this section's camera. At the end the plate is the forecourt of the hall: the hall's camera tips up
 * from it and comes down to the temple front, and the plate, lying on the floor, slides away under it.
 */
import { useEffect, useRef, useState } from "react";
import { asset } from "@/lib/asset";
import { PROCESS } from "@/lib/content";
import { usePin, seg, inOut, outCubic, clamp01, smooth } from "@/v8/progress";
import { type M3, type Sim, CAP_HEAD, ORDER, apply3, chain, comp, core, handIn, handOut, inv, inv3, m3d, metSheet, mul3, overlap, sheet, simM, t2View, viewM } from "@/v8/flow";

type P = readonly [number, number];
type Note = { x: number; y: number; to: "ne" | "nw" | "se" | "sw"; text: string };

/** a figure's size on the plate (plate units; the camera scales them) */
const FW = 1200, FH = 800;
const FIGS: { img: string; at: P; notes: Note[] }[] = [
  { img: "met-fail", at: [0, 0], notes: [{ x: 0.435, y: 0.54, to: "sw", text: "A state its data never confronted" }] },
  { img: "met-plan", at: [1700, -200], notes: [
    { x: 0.215, y: 0.26, to: "ne", text: "Sensors" },
    { x: 0.465, y: 0.39, to: "nw", text: "Tasks" },
    { x: 0.59, y: 0.66, to: "se", text: "Places" },
  ] },
  // the same drawing as One capture's, so its technician can become this figure
  { img: "cap-tech", at: [3300, 500], notes: [
    { x: CAP_HEAD[0] / 1536, y: CAP_HEAD[1] / 1024, to: "nw", text: "Head camera" },
    { x: 991 / 1536, y: 677 / 1024, to: "se", text: "Wrist sensors" },
  ] },
  { img: "met-check", at: [2100, 1500], notes: [
    { x: 0.497, y: 0.36, to: "ne", text: "Checked in layers" },
    { x: 0.72, y: 0.6, to: "se", text: "Synced · labelled" },
  ] },
  { img: "met-deploy", at: [300, 1300], notes: [
    { x: 0.375, y: 0.49, to: "sw", text: "The task it must perform" },
    { x: 0.775, y: 0.44, to: "ne", text: "Evaluated" },
  ] },
];
const CTR = FIGS.map(({ at }) => [at[0] + FW / 2, at[1] + FH / 2] as P);
/** the line from each figure to the next (cubic: start, two handles, end), the last one closing the loop */
const LINKS: [P, P, P, P][] = [
  [[1212, 420], [1460, 420], [1440, 200], [1688, 200]],
  [[2912, 200], [3160, 200], [3040, 900], [3288, 900]],
  [[3900, 1312], [3900, 1700], [3660, 1900], [3312, 1900]],
  [[2088, 1900], [1850, 1900], [1760, 1700], [1512, 1700]],
  [[870, 1288], [850, 1090], [650, 1030], [630, 830]],
];
const BOX = { x: -120, y: -320, w: 4740, h: 2740 };
const LOOP = "Continuous evaluation";

/** the scroll beats: a look at the whole plate, the dive, then a hold on each figure and a flight to the next */
const DIVE: P = [0.05, 0.12];
const HOLD = FIGS.map((_, i) => [0.12 + i * 0.16, 0.22 + i * 0.16] as P);
const FLY = FIGS.slice(0, -1).map((_, i) => [HOLD[i][1], HOLD[i + 1][0]] as P);
const BACK: P = [0.86, 0.93];
const CLOSE: P = [0.9, 0.965];

const bez = (q: [P, P, P, P], t: number): P => {
  const u = 1 - t, a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t;
  return [a * q[0][0] + b * q[1][0] + c * q[2][0] + d * q[3][0], a * q[0][1] + b * q[1][1] + c * q[2][1] + d * q[3][1]];
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const pathD = (q: [P, P, P, P]) => `M${q[0][0]} ${q[0][1]}C${q[1][0]} ${q[1][1]} ${q[2][0]} ${q[2][1]} ${q[3][0]} ${q[3][1]}`;

type Cam = { cx: number; cy: number; s: number; fx: number; fy: number };
/** Fig. 3's drawing pixels on the plate */
const DRAW = FW / 1536;
/** a figure's drawing, with its edges faded out (One capture's own drawing is kept without) */
const edge = (img: string) => (img === "cap-tech" ? "met-tech" : img);
/** a camera as a move of the plate onto the screen */
const simOf = (c: Cam, k = 1): Sim => ({ s: c.s * k, x: c.fx - c.cx * c.s * k, y: c.fy - c.cy * c.s * k });

const mix = (a: Cam, b: Cam, t: number): Cam => ({
  cx: lerp(a.cx, b.cx, t), cy: lerp(a.cy, b.cy, t), s: Math.exp(lerp(Math.log(a.s), Math.log(b.s), t)),
  fx: lerp(a.fx, b.fx, t), fy: lerp(a.fy, b.fy, t),
});

export function Method() {
  const sec = useRef<HTMLElement>(null), pin = useRef<HTMLDivElement>(null);
  const plate = useRef<HTMLDivElement>(null), deep = useRef<SVGSVGElement>(null), lens = useRef<HTMLDivElement>(null);
  const figs = useRef<(HTMLDivElement | null)[]>([]), links = useRef<(SVGPathElement | null)[]>([]);
  const view = useRef<HTMLDivElement>(null), loopLabel = useRef<SVGTextElement>(null), arrow = useRef<SVGPathElement>(null);
  const sideBox = useRef<HTMLDivElement>(null), shade = useRef<HTMLDivElement>(null), label = useRef<HTMLParagraphElement>(null);
  const notes = useRef<(HTMLDivElement | null)[][]>(FIGS.map(() => []));
  const items = useRef<(HTMLLIElement | null)[]>([]), head = useRef<HTMLDivElement>(null), side = useRef<HTMLDivElement>(null);
  const dots = useRef<(HTMLSpanElement | null)[]>([]);
  const geo = useRef({ vw: 0, vh: 0, narrow: false, over: null as Cam | null, at: [] as Cam[], P0: null as Sim | null });
  const last = useRef(new WeakMap<Element, Map<string, string>>());
  // the figures sit off screen on the plate until the camera reaches them, so the browser's own lazy loading would
  // fetch each one too late: load all five once the section is a couple of screens away
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = sec.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setNear(true); io.disconnect(); } }, { rootMargin: "200% 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  /** writes a style only when it changes */
  const put = (el: HTMLElement | SVGElement | null | undefined, prop: string, v: string) => {
    if (!el) return;
    let per = last.current.get(el);
    if (!per) { per = new Map(); last.current.set(el, per); }
    if (per.get(prop) === v) return;
    per.set(prop, v);
    el.style.setProperty(prop, v);
  };

  usePin(sec, (pAll, { rect, vh }) => {
    const g = geo.current, O = g.over, el0 = sec.current;
    if (!O || !el0) return;
    // the hand-overs in from One capture (ein) and out to the hall (eout); p is this section's own story
    const ein = handIn(el0), eout = handOut(el0), next = el0.nextElementSibling;
    const p = core(pAll, rect.height - vh, overlap(el0), next ? overlap(next) : 0);
    // the plate comes out of the dark as the camera pulls back over it; the words come in once it has settled. Going on
    // to the hall, the plate and its words stay where they lie (on the forecourt floor); only the shade behind the
    // words goes, as the camera tips up
    put(view.current, "opacity", smooth(0.1, 0.42, ein).toFixed(3));
    const words = smooth(0.5, 1, ein).toFixed(3);
    put(sideBox.current, "opacity", words); put(label.current, "opacity", words);
    put(shade.current, "opacity", (smooth(0.5, 1, ein) * (1 - smooth(0, 0.18, eout))).toFixed(3));

    // where the camera is
    let cam: Cam, fly = -1, u = 0;
    if (p < DIVE[1]) cam = mix(O, g.at[0], inOut(seg(p, DIVE)));
    else if (p >= BACK[0]) {
      const k = inOut(seg(p, BACK));
      cam = mix(drift(g.at[4], 1), { ...O, s: O.s * (1 + 0.04 * seg(p, [BACK[1], 1])) }, k);
    } else {
      const h = HOLD.findIndex(([a, b]) => p >= a && p < b);
      if (h >= 0) cam = drift(g.at[h], seg(p, HOLD[h]));
      else {
        fly = FLY.findIndex(([a, b]) => p >= a && p < b);
        u = inOut(seg(p, FLY[fly]));
        const a = drift(g.at[fly], 1), b = g.at[fly + 1];
        const q = LINKS[fly], c = bez([[a.cx, a.cy], q[1], q[2], [b.cx, b.cy]], u);
        const m = mix(a, b, u);
        cam = { ...m, cx: c[0], cy: c[1], s: m.s * (1 - 0.24 * Math.sin(Math.PI * u)) };
      }
    }
    const Pq = simOf(cam), sc = Pq.s, tx = Pq.x, ty = Pq.y;
    put(plate.current, "transform", `translate3d(${tx.toFixed(1)}px, ${ty.toFixed(1)}px, 0) scale(${sc.toFixed(5)})`);
    // the plate's lettering grows as the camera pulls back, so it stays legible on the whole plate
    put(plate.current, "--z", Math.min(2.4, Math.max(0.8, Math.sqrt(0.6 / sc))).toFixed(3));
    // the construction drawing underneath moves less: depth
    const Dp = simOf(cam, 0.82);
    put(deep.current, "transform", `translate3d(${Dp.x.toFixed(1)}px, ${Dp.y.toFixed(1)}px, 0) scale(${Dp.s.toFixed(5)})`);
    // the page's camera: pulling back from One capture over this plate (ein), then the hall's, tipping up off it (eout);
    // the whole page moves with it, as the sheet it lies on (rest: this page at rest, to the screen now). In between,
    // the sheet moves with this section's own camera
    const S0 = metSheet(g.vw, g.vh);
    let L: M3 | null = null;
    if (ein < 1) {
      const V = t2View(ein, g.vw, g.vh);
      if (V && S0) { const H = viewM(V, g.vw, g.vh); L = mul3(H, inv3(simM(S0))); sheet.h = H; }
    } else if (eout > 0) L = chain.metM ?? null;
    else if (S0 && g.P0) sheet.h = simM(comp(comp(Pq, inv(g.P0)), S0));
    put(lens.current, "transform", L ? m3d(L) : "none");
    // once the plate has slid away under the camera (its far edge below the screen, or behind the camera), it is gone
    let away = false;
    if (eout > 0 && L) {
      const a = apply3(L, 0, 0), b = apply3(L, g.vw, 0);
      away = (a[2] <= 0 || a[1] > g.vh + 2) && (b[2] <= 0 || b[1] > g.vh + 2);
    }
    put(lens.current, "visibility", (eout > 0 && !L) || away ? "hidden" : "visible");

    // the line, drawn as the camera follows it; the last stretch closes the loop
    for (let i = 0; i < LINKS.length; i++) {
      const k = i < 4 ? seg(p, FLY[i]) : seg(p, CLOSE);
      const e = i < 4 ? inOut(k) : outCubic(k);
      put(links.current[i], "stroke-dashoffset", (1 - e).toFixed(4));
    }
    const closed = seg(p, [CLOSE[1] - 0.02, CLOSE[1] + 0.01]);
    put(loopLabel.current, "opacity", closed.toFixed(3));
    put(arrow.current, "opacity", closed.toFixed(3));

    // the figures develop as the camera reaches them; the callouts draw on while it holds there
    const cur = HOLD.findIndex(([a, b]) => p >= a - 0.03 && p < b + 0.02);
    // while the camera pulls back over the plate, it is all lit; it settles to its first state as the camera stops
    const lit = 0.75 * (1 - smooth(0.72, 1, ein));
    FIGS.forEach((f, i) => {
      const dev = seg(p, [HOLD[i][0] - 0.05, HOLD[i][0] + 0.02]);
      // once the camera moves on, a figure steps back, so the eye stays on the current one; at the end all are lit
      const left = seg(p, [HOLD[i][1] + 0.01, HOLD[i][1] + 0.05]) * (1 - seg(p, BACK));
      // Fig. 3 is One capture's own figure until the hand-over is done
      const own = i === 2 ? smooth(0.85, 1, ein) : 1;
      const base = 0.26 + 0.74 * dev - 0.5 * left;
      put(figs.current[i], "opacity", ((base + (1 - base) * lit) * own).toFixed(3));
      const show = i === cur ? seg(p, [HOLD[i][0] - 0.01, HOLD[i][0] + 0.03]) * (1 - seg(p, [HOLD[i][1] - 0.005, HOLD[i][1] + 0.02])) : 0;
      f.notes.forEach((n, j) => {
        const el = notes.current[i][j];
        if (!el) return;
        const k = clamp01(show * 1.6 - j * 0.3);
        if (k <= 0) { put(el, "opacity", "0"); return; }
        const x = (f.at[0] + n.x * FW) * sc + tx, y = (f.at[1] + n.y * FH) * sc + ty;
        put(el, "transform", `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`);
        put(el, "opacity", k.toFixed(3));
        // keep the label on screen: if it would run off one side, it points the other way
        const w = Math.min(n.text.length * (g.narrow ? 5.6 : 6.6) + 20, g.narrow ? 150 : 999) + 44;
        let east = n.to.endsWith("e");
        if (east && x + w > g.vw - 8) east = false;
        else if (!east && x - w < 8) east = true;
        const dir = `${n.to[0]}${east ? "e" : "w"}`;
        if (!el.classList.contains(`is-${dir}`)) el.className = `met-note is-${dir}`;
        put(el, "--k", k.toFixed(3));
      });
    });

    // the list of steps: the current one open, the ones done kept bright; at the end, all of them
    const end = p >= BACK[0];
    let active = -1;
    if (!end) for (let i = 0; i < HOLD.length; i++) if (p >= HOLD[i][0] - 0.06) active = i;
    items.current.forEach((li, i) => {
      li?.classList.toggle("is-on", i === active);
      li?.classList.toggle("is-done", end || (active >= 0 && i < active));
    });
    dots.current.forEach((d, i) => d?.classList.toggle("is-on", end || (active >= 0 && i <= active)));
    if (g.narrow) {
      // on a phone the title stands under the plate at the start, the open step takes its place, and at the end all
      // five steps are listed under the closed loop
      const t = active < 0 && !end ? 1 : 0;
      put(head.current, "opacity", String(t));
      put(side.current, "opacity", String(1 - t));
    } else {
      put(head.current, "opacity", "1");
      put(side.current, "opacity", "1");
    }
    sec.current?.classList.toggle("is-end", end);
  }, () => {
    const pn = pin.current;
    if (!pn) return;
    // the same test as the stylesheet's phone layout (a window's width there includes its scrollbar)
    const vw = pn.clientWidth, vh = pn.clientHeight, narrow = window.matchMedia("(max-width: 760px)").matches;
    // the whole plate, fitted beside the text (or above it on a phone)
    const over: Cam = narrow
      ? { cx: BOX.x + BOX.w / 2, cy: BOX.y + BOX.h / 2, s: Math.min((vw * 0.94) / BOX.w, (vh * 0.36) / BOX.h), fx: vw / 2, fy: vh * 0.4 }
      : { cx: BOX.x + BOX.w / 2, cy: BOX.y + BOX.h / 2, s: Math.min((vw * 0.62) / BOX.w, (vh * 0.78) / BOX.h), fx: vw * 0.655, fy: vh * 0.53 };
    // each figure, close up
    const fs = narrow ? Math.min((vw * 1.08) / FW, (vh * 0.42) / FH) : Math.min((vw * 0.54) / FW, (vh * 0.7) / FH);
    const fx = narrow ? vw / 2 : vw * 0.655, fy = narrow ? vh * 0.37 : vh * 0.52;
    const P0 = simOf(over);
    geo.current = { vw, vh, narrow, over, at: CTR.map(([cx, cy]) => ({ cx, cy, s: fs, fx, fy })), P0 };
    // where One capture's figure lands (Fig. 3 at the start), and how far this camera moves by the end
    chain.metStart = comp(P0, { s: DRAW, x: FIGS[2].at[0], y: FIGS[2].at[1] });
    chain.metMove = comp(simOf(over, 1.04), inv(P0));
    // the plate at the end, which the hall's camera finds lying on its forecourt
    chain.metPlate = simOf(over, 1.04);
    last.current = new WeakMap();
  }, ORDER.late);

  return (
    <section ref={sec} className="met" aria-labelledby="met-title">
      <div ref={pin} className="met-pin">
        <div ref={lens} className="met-lens">
        <div ref={view} className="met-view" aria-hidden>
          <svg ref={deep} className="met-deep" width="1" height="1">
            {CTR.map(([x, y], i) => (
              <g key={i}>
                <circle cx={x} cy={y} r={760} />
                <circle cx={x} cy={y} r={1040} className="is-faint" />
                <path d={`M${x - 900} ${y}H${x + 900}M${x} ${y - 900}V${y + 900}`} />
              </g>
            ))}
          </svg>
          <div ref={plate} className="met-plate">
            <svg className="met-lines" width="1" height="1">
              {LINKS.map((q, i) => <path key={`g${i}`} d={pathD(q)} className="met-guide" />)}
              {LINKS.map((q, i) => (
                <path key={i} ref={(el) => { links.current[i] = el; }} d={pathD(q)} pathLength={1} className={i === 4 ? "is-loop" : undefined} />
              ))}
              <path ref={arrow} className="met-arrow" d="M600 842 L630 806 L660 842" />
              <text ref={loopLabel} className="met-loop met-z" x={850} y={1084} style={{ transform: "scale(var(--z, 1))", transformOrigin: "820px 1070px" }}>{LOOP}</text>
            </svg>
            {FIGS.map((f, i) => (
              <div key={f.img} ref={(el) => { figs.current[i] = el; }} className="met-fig" style={{ left: f.at[0], top: f.at[1] }}>
                {near && (
                  // (the drawings' edges fade out in the files themselves: a mask here costs a frame whenever they fade)
                  <img
                    src={asset(`/v8/${edge(f.img)}-e.webp`)}
                    srcSet={`${asset(`/v8/${edge(f.img)}-sm-e.webp`)} ${f.img === "cap-tech" ? 1000 : 900}w, ${asset(`/v8/${edge(f.img)}-e.webp`)} 1536w`}
                    sizes="(max-width: 760px) 110vw, 56vw" alt="" decoding="async"
                  />
                )}
              </div>
            ))}
            <svg className="met-marks" width="1" height="1">
              {FIGS.map((f, i) => (
                <g key={f.img}>
                  <text className="met-fignum met-z" x={f.at[0] + 8} y={f.at[1] + FH + 64} style={{ transform: "scale(var(--z, 1))", transformOrigin: `${f.at[0] + 8}px ${f.at[1] + FH + 20}px` }}>Fig. {i + 1}</text>
                  <g className="met-z" style={{ transform: "scale(var(--z, 1))", transformOrigin: `${f.at[0] - 10}px ${f.at[1] - 10}px` }}>
                    <circle className="met-ball" cx={f.at[0] - 10} cy={f.at[1] - 10} r={46} />
                    <text className="met-balltext" x={f.at[0] - 10} y={f.at[1] - 10}>{PROCESS.steps[i].n}</text>
                  </g>
                </g>
              ))}
            </svg>
          </div>
          {FIGS.map((f, i) => f.notes.map((n, j) => (
            <div key={`${i}-${j}`} ref={(el) => { notes.current[i][j] = el; }} className={`met-note is-${n.to}`}>
              <i /><b /><span>{n.text}</span>
            </div>
          )))}
        </div>
        <div ref={shade} className="met-shade" aria-hidden />

        <div ref={sideBox} className="met-side">
          <div ref={head} className="met-head">
            <p className="film-kicker">{PROCESS.kicker}</p>
            <h2 id="met-title" className="film-h2 met-h2">{PROCESS.title}</h2>
          </div>
          <div ref={side}>
            <ol className="met-steps">
              {PROCESS.steps.map((s, i) => (
                <li key={s.n} ref={(el) => { items.current[i] = el; }}>
                  <h3><span>{s.n}</span>{s.title}</h3>
                  <div className="met-body"><p>{s.body}</p></div>
                </li>
              ))}
            </ol>
            <p className="met-dots" aria-hidden>{PROCESS.steps.map((s, i) => <span key={s.n} ref={(el) => { dots.current[i] = el; }} />)}</p>
          </div>
        </div>
        <p ref={label} className="label met-label">Illustrations</p>
        </div>
      </div>
    </section>
  );
}

/** while the camera holds on a figure it keeps moving: a slow push in and a slight drift */
function drift(c: Cam, k: number): Cam {
  return { ...c, s: c.s * (1 + 0.045 * k), cx: c.cx + 26 * k, cy: c.cy - 8 * k };
}
