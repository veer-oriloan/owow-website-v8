"use client";
/**
 * "One capture": the site's own sentence about a capture, acted out by two drawings while the section is pinned.
 *  - Fig. 1, a technician fitting a gear onto a shaft, wearing the four sensors of a capture.
 *  - "What the hands see, the sound of the work, how the wrist turns under load and how firmly it grips": the camera
 *    moves to each sensor in turn and a card beside him plays what that sensor records.
 *  - "recorded in sync": all four cards open at once and play together on one clock; every sensor pulses at the same
 *    instants (fingers close, the gear seats, the hands let go).
 *  - "and labelled step by step": the same task as five drawings (Fig. 2), each labelled, lit in turn.
 *  - "so a model learns the whole act, not a slice of it": a bracket under one step widens to all five.
 *  - Then the title comes back, every sentence lit, and an inspection stamp: verified in layers.
 * The sentence being acted out is lit as it goes. Signals drawn in the cards are illustrations, not a real dataset.
 * It is one stretch of the page's film (src/v8/flow.ts): this page lies on the drafting sheet a little way from the
 * film's last frame, turned a quarter round; the page's camera lifts off the film, swings round and comes down over
 * it. The sheet under him moves with this section's own camera. At the end the page's camera pulls back and up, and
 * the figure, set aside, becomes Fig. 3 of How we work.
 */
import { useEffect, useRef, useState } from "react";
import { asset } from "@/lib/asset";
import { CAPTURE, MANIFEST } from "@/lib/content";
import { usePin, seg, inOut, outCubic, clamp01, smooth } from "@/v8/progress";
import { type M3, type Sim, CAP_HEAD, capEndSheet, capSheet, chain, comp, core, handIn, handOut, inv, inv3, m3d, mul3, overlap, sheet, simM, t1View, t2View, viewM } from "@/v8/flow";

type P = readonly [number, number];
type Cam = { cx: number; cy: number; s: number; fx: number; fy: number };
type Rect = { x: number; y: number; w: number; h: number };

/** the layout that stacks drawing, card and words (phones, and tablets held upright); the stylesheet uses the same */
const STACK = "(max-width: 760px), (orientation: portrait) and (max-width: 1100px)";

/** Fig. 1: the drawing's size and the box the figure fills in it (drawing pixels) */
const IW = 1536, IH = 1024;
const FIG = { x: 335, y: 30, w: 786, h: 990 };
const T = CAPTURE.tracks;
/** the four sensors on him (measured on the drawing), the point the camera looks at for each, and how close it goes */
const SENSES: { key: string; name: string; gear: string; pts: P[]; look: P; zoom: number }[] = [
  { key: "sight", name: T.sight.name, gear: "Head camera", pts: [CAP_HEAD], look: [790, 250], zoom: 1.55 },
  { key: "sound", name: T.sound.name, gear: "Microphone", pts: [[671, 392]], look: [700, 420], zoom: 1.5 },
  { key: "motion", name: T.motion.name, gear: "Wrist sensors", pts: [[991, 677], [541, 636]], look: [766, 610], zoom: 1.28 },
  { key: "touch", name: T.touch.name, gear: "Grip sensors", pts: [[840, 612], [740, 548]], look: [790, 590], zoom: 1.55 },
];
/** Fig. 2: the same task in five drawings (each 290 x 374) */
const STEPS = ["Reach", "Grip", "Align", "Seat", "Release"];
const AR = 290 / 374;

/** the sentence, cut where the drawings act out each part (the cuts keep the site's copy exactly as written) */
const CUTS = ["the sound", "how the wrist", "and how firmly", "— recorded", "and labelled", "so a model"];
const PHRASES = (() => {
  const out: string[] = [];
  let rest = CAPTURE.body;
  for (const c of CUTS) {
    const i = rest.indexOf(c);
    if (i < 0) return [CAPTURE.body];
    out.push(rest.slice(0, i));
    rest = rest.slice(i);
  }
  out.push(rest);
  return out;
})();
const TITLE = CAPTURE.title.split(/(?<=\.)\s+/);
const STAMP_TEXT = `${TITLE[TITLE.length - 1].replace(/\.$/, "")} · ${MANIFEST[MANIFEST.length - 1].what} · `.toUpperCase();

/** the beats, as parts of the pinned scroll */
const INTRO: P = [0, 0.055];
const HOLD: P[] = [0, 1, 2, 3].map((i) => [0.08 + i * 0.115, 0.17 + i * 0.115] as P);
const SYNC: P = [0.55, 0.67];
const OUT: P = [0.675, 0.72];
const STEP: P = [0.72, 0.86];
const SLICE: P = [0.858, 0.872];
const WHOLE: P = [0.88, 0.91];
const STAMP: P = [0.925, 0.96];

/** the recording the cards play: ten seconds of the task, with three moments of contact */
const DUR = 10;
const EVENTS = [0.3, 0.66, 0.84];
const wob = (t: number, k: number) => Math.sin(t * 91 + k) * 0.5 + Math.sin(t * 237 + k * 2.1) * 0.3 + Math.sin(t * 553 + k * 0.7) * 0.2;
const near = (t: number, c: number, w: number) => Math.exp(-(((t - c) / w) ** 2));
const hits = (t: number, w: number) => EVENTS.reduce((s, e) => s + near(t, e, w), 0);
const WAVE = (() => {
  let d = "";
  for (let i = 0; i < 200; i++) {
    const t = i / 199;
    const a = Math.min(1, 0.08 + 0.12 * Math.abs(wob(t, 1)) + 0.1 * near(t, 0.5, 0.14) + 0.85 * hits(t, 0.009)) * 46;
    d += `M${(t * 1000).toFixed(1)} ${(50 - a).toFixed(1)}V${(50 + a).toFixed(1)}`;
  }
  return d;
})();
const curve = (f: (t: number) => number, n = 220) =>
  Array.from({ length: n }, (_, i) => { const t = i / (n - 1); return `${i ? "L" : "M"}${(t * 1000).toFixed(1)} ${f(t).toFixed(1)}`; }).join("");
const IMU_R = curve((t) => 30 + 12 * wob(t, 3) * (0.4 + near(t, 0.12, 0.1) + near(t, 0.5, 0.12)) + 20 * (near(t, 0.3, 0.008) - near(t, 0.66, 0.008) + near(t, 0.84, 0.008)));
const IMU_L = curve((t) => 72 + 9 * wob(t, 7) * (0.35 + near(t, 0.25, 0.08) + near(t, 0.7, 0.1)) - 16 * hits(t, 0.008));
/** how firmly the fingers hold the gear (0..1): nothing until they close on it, a squeeze as it seats, then let go */
const grip = (t: number) => {
  const hold = clamp01((t - 0.24) / 0.07) * (1 - clamp01((t - 0.82) / 0.05));
  return hold * (0.5 + 0.04 * wob(t, 4) + 0.4 * near(t, 0.66, 0.035));
};
/** how far the wrist has turned (degrees): small corrections while reaching, a quarter turn to seat the gear */
const turn = (t: number) => 16 * Math.sin(t * 19) * (0.3 + near(t, 0.15, 0.1)) + 90 * smooth(0.55, 0.68, t) - 90 * smooth(0.84, 0.97, t);

const clock = (s: number) => `00:${s < 10 ? "0" : ""}${s.toFixed(1)}`;
const f1 = (v: number) => v.toFixed(1);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const mix = (a: Cam, b: Cam, t: number): Cam => ({
  cx: lerp(a.cx, b.cx, t), cy: lerp(a.cy, b.cy, t), s: Math.exp(lerp(Math.log(a.s), Math.log(b.s), t)),
  fx: lerp(a.fx, b.fx, t), fy: lerp(a.fy, b.fy, t),
});
const mixRect = (a: Rect, b: Rect, t: number): Rect => ({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), w: lerp(a.w, b.w, t), h: lerp(a.h, b.h, t) });
/** the camera that shows a box of the drawing inside a box of the screen */
const fit = (sx0: number, sy0: number, sx1: number, sy1: number, k = 1): Cam => ({
  cx: FIG.x + FIG.w / 2, cy: FIG.y + FIG.h / 2, s: Math.min((sx1 - sx0) / FIG.w, (sy1 - sy0) / FIG.h) * k,
  fx: (sx0 + sx1) / 2, fy: (sy0 + sy1) / 2,
});
/** a camera as a move of the drawing onto the screen */
const simOf = (c: Cam): Sim => ({ s: c.s, x: c.fx - c.cx * c.s, y: c.fy - c.cy * c.s });

type Geo = {
  ok: boolean; vw: number; vh: number; stack: boolean; pad: number;
  keys: [number, Cam][];
  card: { x: number; w: number; t0: number; b0: number; hh: number; gap: number; one: number; all: number; bar: number };
  zone: Rect; cells: Rect[];
  strip: { pw: number; ph: number; gap: number; y: number; x0: number; kf: number; gf: number; fy: number };
  lift: number;
  /** on a phone, how far the title sits below the top of the longer sentence it shares a place with */
  drop: number;
  /** on a phone, where the figure's room ends: at first, while the cards are open, and at the end */
  room: [number, number, number];
};

export function Layers() {
  const sec = useRef<HTMLElement>(null), pin = useRef<HTMLDivElement>(null);
  const view = useRef<HTMLDivElement>(null), stage = useRef<HTMLDivElement>(null), lens = useRef<HTMLDivElement>(null);
  const label = useRef<HTMLParagraphElement>(null);
  const rings = useRef<(HTMLDivElement | null)[]>([]), wires = useRef<(SVGPathElement | null)[]>([]);
  const cards = useRef<(HTMLDivElement | null)[]>([]), clocks = useRef<(HTMLTimeElement | null)[]>([]);
  const fills = useRef<(HTMLElement | null)[]>([]), heads = useRef<(HTMLElement | null)[]>([]);
  const pov = useRef<HTMLImageElement>(null), waveLit = useRef<HTMLDivElement>(null), imuLit = useRef<HTMLDivElement>(null);
  const gyro = useRef<SVGGElement>(null), needle = useRef<SVGGElement>(null), dial = useRef<SVGPathElement>(null);
  const syncLine = useRef<HTMLDivElement>(null);
  const text = useRef<HTMLDivElement>(null), h2 = useRef<HTMLHeadingElement>(null), say = useRef<HTMLParagraphElement>(null);
  const kick = useRef<HTMLParagraphElement>(null);
  const lines = useRef<(HTMLSpanElement | null)[]>([]), bits = useRef<(HTMLSpanElement | null)[]>([]);
  const panels = useRef<(HTMLElement | null)[]>([]), plabs = useRef<(HTMLParagraphElement | null)[]>([]);
  const brace = useRef<HTMLDivElement>(null), slice = useRef<HTMLSpanElement>(null), whole = useRef<HTMLSpanElement>(null);
  const stamp = useRef<HTMLDivElement>(null);
  const geo = useRef<Geo>({ ok: false } as Geo);
  const last = useRef(new WeakMap<Element, Map<string, string>>());
  // the cards and the second drawing are hidden until their turn, so the browser's own lazy loading would fetch them
  // too late: load everything once the section is a couple of screens away
  const [close, setClose] = useState(false);
  useEffect(() => {
    const el = sec.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setClose(true); io.disconnect(); } }, { rootMargin: "200% 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  /** writes a style, an attribute ("@name") or the text only when it changes */
  const put = (el: Element | null | undefined, prop: string, v: string) => {
    if (!el) return;
    let per = last.current.get(el);
    if (!per) { per = new Map(); last.current.set(el, per); }
    if (per.get(prop) === v) return;
    per.set(prop, v);
    if (prop === "text") el.textContent = v;
    else if (prop[0] === "@") el.setAttribute(prop.slice(1), v);
    else (el as HTMLElement).style.setProperty(prop.startsWith("--") ? prop : prop.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`), v);
  };

  usePin(sec, (pAll, { rect, vh }) => {
    const g = geo.current, el0 = sec.current;
    if (!g.ok || !el0) return;
    const st = g.stack;
    // the hand-overs: in from the film (ein), out to How we work (eout); p is this section's own story between them
    const ein = handIn(el0), eout = handOut(el0);
    const next = el0.nextElementSibling;
    const p = core(pAll, rect.height - vh, overlap(el0), next ? overlap(next) : 0);
    // the words are on the page from the first (the camera finds them); they go as it pulls back for How we work
    const words = 1 - smooth(0.05, 0.4, eout);
    const leave = smooth(0.02, 0.34, eout);

    // the camera on Fig. 1: the whole figure, each sensor close up, the whole figure again, then aside for Fig. 2
    let cam = g.keys[g.keys.length - 1][1];
    for (let i = 0; i < g.keys.length - 1; i++) {
      const [a, ca] = g.keys[i], [b, cb] = g.keys[i + 1];
      if (p < b) { cam = p <= a ? ca : mix(ca, cb, inOut(seg(p, [a, b]))); break; }
    }
    const tx = cam.fx - cam.cx * cam.s, ty = cam.fy - cam.cy * cam.s;
    const scr = (q: P): P => [q[0] * cam.s + tx, q[1] * cam.s + ty];
    put(stage.current, "transform", `translate3d(${f1(tx)}px, ${f1(ty)}px, 0) scale(${cam.s.toFixed(5)})`);
    const out = seg(p, OUT), fade = 1 - out;
    const w = inOut(seg(p, WHOLE));
    // at the end he dims to the plate's ink as he becomes its Fig. 3
    const ink = st ? Math.max(1 - out * 1.4, w) : 1 - 0.4 * out + 0.25 * w;
    put(stage.current, "opacity", (lerp(ink, 0.26, smooth(0.25, 0.85, eout)) * (1 - smooth(0.85, 1, eout))).toFixed(3));
    if (st) {
      // the drawing ends where its room ends: a big figure at first, smaller while the cards are open
      const [r0, r1, r2] = g.room;
      const edge = lerp(lerp(r0, r1, inOut(seg(p, [INTRO[1], HOLD[0][0] + 0.012]))), r2, inOut(seg(p, [OUT[0], OUT[1] + 0.01])));
      put(view.current, "--F0", `${f1(edge - 44)}px`);
      put(view.current, "--F1", `${f1(edge)}px`);
    } else put(view.current, "--o", out.toFixed(3));

    // the page's camera: coming down over this page from the film (ein), pulling back from it to How we work (eout);
    // the whole page moves with it, as the sheet it lies on (rest: this page at rest, to the screen now)
    let M: M3 | null = null;
    const S0 = capSheet(g.vw, g.vh), R = chain.capRest;
    if (ein < 1) {
      const V = t1View(ein, g.vw, g.vh);
      if (V && S0) M = mul3(viewM(V, g.vw, g.vh), inv3(simM(S0)));
    } else if (eout > 0) {
      const V = t2View(eout, g.vw, g.vh), SE = capEndSheet(g.vw, g.vh);
      if (V && SE) { const H = viewM(V, g.vw, g.vh); M = mul3(H, inv3(simM(SE))); sheet.h = H; }
    } else if (S0 && R) sheet.h = simM(comp(comp(simOf(cam), inv(R)), S0));
    put(lens.current, "transform", M ? m3d(M) : "none");

    // which card is open, and the moment all four open together
    const sk = seg(p, [HOLD[3][1], SYNC[0]]);
    const open = SENSES.map((_, j) => {
      const a = seg(p, [HOLD[j][0] - 0.03, HOLD[j][0] + 0.005]);
      const b = j < 3 ? seg(p, [HOLD[j][1] - 0.005, HOLD[j][1] + 0.03]) : 0;
      return Math.max(a * (1 - b), sk);
    });
    // each card plays the recording through while it's open; then all four rewind and play it again together
    const ts = SENSES.map((_, j) => {
      if (p >= SYNC[0]) return seg(p, [SYNC[0] + 0.005, SYNC[1] - 0.005]);
      if (p >= HOLD[3][1]) return 1 - inOut(sk);
      return seg(p, [HOLD[j][0] + 0.005, HOLD[j][1] - 0.012]);
    });

    // where the cards are: a column beside him (open one tall, the rest folded), or one card under him on a phone
    let rects: Rect[];
    const c = g.card;
    if (st) {
      const k = inOut(sk);
      rects = g.cells.map((cell) => mixRect(g.zone, cell, k));
    } else {
      const n = open.reduce((s, v) => s + v, 0);
      const each = n <= 1 ? c.one : lerp(c.one, c.all, (n - 1) / 3);
      const hs = open.map((o) => c.hh + o * each);
      const total = hs.reduce((s, v) => s + v, 0) + 3 * c.gap;
      let y = c.t0 + (c.b0 - c.t0 - total) / 2;
      rects = hs.map((h) => { const r = { x: c.x, y, w: c.w, h }; y += h + c.gap; return r; });
    }
    SENSES.forEach((s, j) => {
      const el = cards.current[j], r = rects[j];
      put(el, "transform", `translate3d(${f1(r.x)}px, ${f1(r.y)}px, 0)`);
      put(el, "height", `${f1(r.h)}px`);
      if (st) put(el, "width", `${f1(r.w)}px`);
      put(el, "opacity", ((st ? open[j] : 1) * fade * words).toFixed(3));
      el?.classList.toggle("is-on", open[j] > 0.5);
      el?.classList.toggle("is-pending", p < HOLD[j][0] - 0.03);
      const t = ts[j];
      put(clocks.current[j], "text", clock(t * DUR));
      put(fills.current[j], "transform", `scaleX(${t.toFixed(4)})`);
      put(heads.current[j], "transform", `translate3d(${(t * 100).toFixed(2)}%, 0, 0)`);
    });
    // what each sensor records, played to the card's clock
    const [t0, t1, t2, t3] = ts;
    put(pov.current, "objectPosition", `${(50 + 9 * Math.sin(t0 * 5)).toFixed(1)}% ${(40 + 8 * Math.sin(t0 * 3.4 + 1)).toFixed(1)}%`);
    put(waveLit.current, "clipPath", `inset(0 ${((1 - t1) * 100).toFixed(2)}% 0 0)`);
    put(imuLit.current, "clipPath", `inset(0 ${((1 - t2) * 100).toFixed(2)}% 0 0)`);
    put(gyro.current, "@transform", `rotate(${turn(t2).toFixed(1)})`);
    const gr = grip(t3);
    put(dial.current, "strokeDashoffset", (1 - gr).toFixed(4));
    put(needle.current, "@transform", `rotate(${(-90 + 180 * gr).toFixed(1)} 60 62)`);

    // a ring on each sensor while its card is open (all of them in sync), pulsing at every moment of contact; a line
    // from the sensor to its card
    let ri = 0;
    SENSES.forEach((s, j) => {
      const hold = seg(p, [HOLD[j][0] - 0.015, HOLD[j][0] + 0.015]) * (j < 3 ? 1 - seg(p, [HOLD[j][1] - 0.005, HOLD[j][1] + 0.02]) : 1);
      const v = Math.max(hold, sk) * fade;
      const hit = v > 0.05 ? EVENTS.reduce((m, e) => Math.max(m, near(ts[j], e, 0.035)), 0) : 0;
      s.pts.forEach((q) => {
        const el = rings.current[ri++], [x, y] = scr(q);
        put(el, "transform", `translate3d(${f1(x)}px, ${f1(y)}px, 0)`);
        put(el, "opacity", v.toFixed(3));
        put(el, "--hit", hit.toFixed(3));
      });
      const wire = wires.current[j], wv = st ? hold * (1 - sk) * fade : v;
      if (wv > 0.001) {
        const [sx, sy] = scr(s.pts[0]), r = rects[j];
        if (st) {
          const ax = Math.min(r.x + r.w - 24, Math.max(r.x + 24, sx));
          put(wire, "@d", `M${f1(sx)} ${f1(sy + 12)}L${f1(ax)} ${f1(r.y)}`);
        } else {
          const ay = r.y + c.hh / 2;
          put(wire, "@d", `M${f1(sx + 10)} ${f1(sy)}L${f1(r.x - 28)} ${f1(ay)}L${f1(r.x)} ${f1(ay)}`);
        }
      }
      put(wire, "strokeDashoffset", (1 - outCubic(wv)).toFixed(4));
      put(wire, "opacity", wv > 0.001 ? "1" : "0");
    });
    // in sync: one clock line through all four cards
    if (!st) {
      const r0 = rects[0], r3 = rects[3], t = ts[0];
      const y0 = r0.y + r0.h - c.bar, y1 = r3.y + r3.h - c.bar;
      put(syncLine.current, "transform", `translate3d(${f1(c.x + 14 + t * (c.w - 28))}px, ${f1(y0)}px, 0)`);
      put(syncLine.current, "height", `${f1(Math.max(0, y1 - y0))}px`);
      put(syncLine.current, "opacity", (seg(p, [SYNC[0] - 0.012, SYNC[0] + 0.004]) * fade).toFixed(3));
      put(syncLine.current, "--hit", EVENTS.reduce((m, e) => Math.max(m, near(t, e, 0.03)), 0).toFixed(3));
    }

    // Fig. 2: the task in five drawings, lit one by one (a phone follows them one at a time, then steps back)
    const sIn = seg(p, [OUT[0] + 0.026, OUT[1] + 0.012]), u = seg(p, STEP);
    const cur = p < STEP[0] ? -1 : p >= STEP[1] ? 5 : Math.min(4, Math.floor(u * 5));
    const S = g.strip;
    let pan = 0;
    if (st) {
      const f = u * 5, k = Math.min(4, Math.floor(f));
      pan = Math.min(4, k + smooth(0.72, 1, f - k));
      // back to the middle step for "a slice"
      if (p >= STEP[1]) pan = 4 - 2 * inOut(seg(p, [STEP[1], SLICE[1]]));
    }
    const pr: Rect[] = STEPS.map((_, i) => {
      if (!st) return { x: S.x0 + i * (S.pw + S.gap), y: S.y, w: S.pw, h: S.ph };
      const a = { x: g.vw / 2 + (i - pan) * (S.pw + S.gap) - S.pw / 2, y: S.y, w: S.pw, h: S.ph };
      const b = { x: S.x0 + i * (S.pw * S.kf + S.gf), y: S.fy, w: S.pw * S.kf, h: S.ph * S.kf };
      return mixRect(a, b, w);
    });
    STEPS.forEach((_, i) => {
      const r = pr[i], el = panels.current[i], lab = plabs.current[i];
      const lit = cur === 5 || i === cur ? 1 : i < cur ? 0.78 : 0.26;
      put(el, "transform", `translate3d(${f1(r.x)}px, ${f1(r.y + (1 - outCubic(sIn)) * 48)}px, 0) scale(${(r.w / S.pw).toFixed(4)})`);
      put(el, "opacity", (sIn * lit * (1 - leave)).toFixed(3));
      el?.classList.toggle("is-on", i === cur);
      put(lab, "transform", `translate3d(${f1(r.x)}px, ${f1(r.y + r.h + 12 + (1 - outCubic(sIn)) * 48)}px, 0)`);
      put(lab, "opacity", (sIn * (st ? 1 - w : 1) * (i <= cur ? 1 : 0.4) * (1 - leave)).toFixed(3));
      lab?.classList.toggle("is-on", i === cur);
    });
    // "not a slice of it": a bracket under one step, then under all five
    const bv = seg(p, SLICE), bk = w;
    const from = pr[2], a = pr[0], b = pr[4];
    const bx = lerp(from.x, a.x, bk), bw = lerp(from.w, b.x + b.w - a.x, bk);
    const by = Math.max(from.y + from.h, b.y + b.h) + (st ? lerp(44, 12, bk) : 40);
    put(brace.current, "transform", `translate3d(${f1(bx)}px, ${f1(by)}px, 0)`);
    put(brace.current, "width", `${f1(bw)}px`);
    put(brace.current, "opacity", (bv * (1 - leave)).toFixed(3));
    brace.current?.classList.toggle("is-whole", bk > 0.5);
    put(slice.current, "opacity", (1 - bk).toFixed(3));
    put(whole.current, "opacity", bk.toFixed(3));
    // verified in layers: the stamp
    const sv = outCubic(seg(p, STAMP)), size = st ? 88 : 128;
    const stx = Math.min(b.x + b.w - size * 0.62, g.vw - size - 8);
    put(stamp.current, "transform", `translate3d(${f1(stx)}px, ${f1(b.y - size * 0.42)}px, 0) rotate(-14deg) scale(${(1.7 - 0.7 * sv).toFixed(3)})`);
    put(stamp.current, "opacity", (sv * (1 - leave)).toFixed(3));

    // the sentence: the part being acted out lit and underlined, the parts before it kept
    const TH = [...HOLD.map((h) => h[0] - 0.03), SYNC[0] - 0.035, OUT[0] + 0.02, SLICE[0] - 0.004];
    let act = -1;
    TH.forEach((v, i) => { if (p >= v) act = i; });
    const fin = p >= STAMP[0];
    bits.current.forEach((el, i) => {
      el?.classList.toggle("is-on", !fin && i === act);
      el?.classList.toggle("is-done", fin || i < act);
    });
    const litT = [true, p >= STEP[0], p >= STAMP[0]];
    lines.current.forEach((el, i) => el?.classList.toggle("is-on", litT[i]));
    // the title, then the sentence in its place while it's acted out, then the title again with every line lit
    const back = seg(p, [STAMP[0] - 0.012, STAMP[0] + 0.012]);
    put(text.current, "opacity", words.toFixed(3));
    put(label.current, "opacity", words.toFixed(3));
    if (st) {
      const intro = 1 - seg(p, [INTRO[1], HOLD[0][0] - 0.012]);
      const t = Math.max(intro, back);
      put(h2.current, "opacity", t.toFixed(3));
      put(say.current, "opacity", Math.min(1 - intro, 1 - back).toFixed(3));
      put(kick.current, "transform", `translate3d(0, ${f1(g.drop * inOut(t))}px, 0)`);
    } else {
      put(h2.current, "opacity", Math.max(1 - seg(p, [OUT[0], OUT[0] + 0.02]), back).toFixed(3));
      put(say.current, "transform", `translate3d(0, ${f1(-g.lift * inOut(out))}px, 0)`);
      put(say.current, "opacity", (1 - back).toFixed(3));
    }

  }, () => {
    const pn = pin.current, tx = text.current, hd = h2.current, sy = say.current;
    if (!pn || !tx || !hd || !sy) return;
    const vw = pn.clientWidth, vh = pn.clientHeight, stack = window.matchMedia(STACK).matches;
    const pad = tx.offsetLeft;
    const hh = parseFloat(getComputedStyle(pn).getPropertyValue("--hh")) || 42;
    let keys: [number, Cam][], card: Geo["card"], zone: Rect, cells: Rect[], strip: Geo["strip"], room: Geo["room"] = [0, 0, 0];
    const camsAt = (O: Cam, fx: number, fy: number, aside: Cam, first = O): [number, Cam][] => {
      const C = SENSES.map((s) => ({ cx: s.look[0], cy: s.look[1], s: O.s * s.zoom, fx, fy }));
      return [
        [0, first], [INTRO[1], first],
        ...HOLD.flatMap((h, i): [number, Cam][] => [[h[0] + 0.012, C[i]], [h[1], { ...C[i], s: C[i].s * 1.035 }]]),
        [SYNC[0], O], [OUT[0], O], [OUT[1] + 0.01, aside],
      ];
    };
    if (stack) {
      // phone: the figure on top, one card under him, the words at the bottom
      const top = 94, cz1 = vh - 18 - tx.offsetHeight - 16, figB = top + (cz1 - top) * 0.58;
      const zw = Math.min(vw - 2 * pad, 640), zx = (vw - zw) / 2;
      zone = { x: zx, y: figB + 10, w: zw, h: cz1 - figB - 10 };
      const cw = (zw - 8) / 2, ch = (zone.h - 8) / 2;
      cells = [0, 1, 2, 3].map((j) => ({ x: zx + (j % 2) * (cw + 8), y: zone.y + Math.floor(j / 2) * (ch + 8), w: cw, h: ch }));
      card = { x: zx, w: zw, t0: 0, b0: 0, hh, gap: 8, one: 0, all: 0, bar: 13 };
      // Fig. 2 follows the steps big, one at a time, then steps back to show all five under the figure
      const space = cz1 - top - 64;
      const pw = Math.min(vw * 0.62, 300, space * 0.82 * AR), ph = pw / AR, gap = 12;
      const gf = 6, kf = (vw - 2 * pad - 4 * gf) / (5 * pw);
      const fy = cz1 - 58 - ph * kf;
      strip = { pw, ph, gap, y: top + (space - ph) / 2 + 6, x0: pad, kf, gf, fy };
      const O = fit(pad, top, vw - pad, figB, 0.98);
      // at first he fills the room the cards will take
      keys = camsAt(O, vw / 2, (top + figB) / 2, fit(pad, top + 4, vw - pad, fy - 30, 0.96), fit(pad, top, vw - pad, cz1 - 10, 0.98));
      room = [cz1 - 6, figB - 2, fy - 22];
      sy.style.transform = "";
    } else {
      // desktop: the words on the left, the figure in the middle, the cards in a column on the right
      const L = pad + tx.offsetWidth + Math.max(24, vw * 0.03);
      const cw = Math.min(340, Math.max(250, vw * 0.21)), cx = vw - pad - cw;
      const t0 = 114, b0 = vh - 26, free = b0 - t0 - 4 * hh - 3 * 10;
      card = { x: cx, w: cw, t0, b0, hh, gap: 10, one: Math.min(cw * 0.8, free), all: Math.min(free / 4, cw * 0.62), bar: 13 };
      zone = { x: 0, y: 0, w: 0, h: 0 };
      cells = [];
      const O = fit(L, 88, cx - 24, vh - 36, 0.97);
      // Fig. 2 across the whole width at the bottom, the figure set aside above it
      const gap = Math.max(12, vw * 0.014), avail = vw - 2 * pad;
      const ph = Math.min(vh * 0.34, (avail - 4 * gap) / 5 / AR), pw = ph * AR;
      const y = vh - 28 - 46 - 40 - ph;
      strip = { pw, ph, gap, y, x0: (vw - (5 * pw + 4 * gap)) / 2, kf: 1, gf: gap, fy: y };
      // close up, the camera looks a little right of the middle, so the drawing stays clear of the words
      keys = camsAt(O, O.fx + Math.min(48, vw * 0.03), O.fy, fit(L, 92, vw - pad, y - 26, 0.95));
      pn.style.setProperty("--L", `${Math.round(L)}px`);
      pn.style.setProperty("--R", `${Math.round(cx)}px`);
      if (kick.current) kick.current.style.transform = "";
    }
    panels.current.forEach((el) => { if (el) { el.style.width = `${strip.pw}px`; el.style.height = `${strip.ph}px`; } });
    cards.current.forEach((el) => { if (el) el.style.width = `${card.w}px`; });
    last.current = new WeakMap();
    geo.current = { ok: true, vw, vh, stack, pad, keys, card, zone, cells, strip, lift: sy.offsetTop - hd.offsetTop, drop: sy.offsetHeight - hd.offsetHeight, room };
    // where the film hands him over, and where he is set aside for How we work
    chain.capRest = simOf(keys[0][1]);
    chain.capEnd = simOf(keys[keys.length - 1][1]);
  });

  return (
    <section ref={sec} className="cap" aria-labelledby="cap-title">
      <div ref={pin} className="cap-pin">
        <div ref={lens} className="cap-lens">
        <div className="cap-move">
        <div ref={view} className="cap-view" aria-hidden>
          <div ref={stage} className="cap-stage">
            {close && <img src={asset("/v8/cap-tech.webp")} width={IW} height={IH} alt="" decoding="async" />}
          </div>
        </div>
        <svg className="cap-wires" aria-hidden>
          {SENSES.map((s, j) => <path key={s.key} ref={(el) => { wires.current[j] = el; }} pathLength={1} />)}
        </svg>
        {SENSES.flatMap((s) => s.pts.map((_, k) => `${s.key}${k}`)).map((id, i) => (
          <div key={id} ref={(el) => { rings.current[i] = el; }} className="cap-ring" aria-hidden />
        ))}

        {SENSES.map((s, j) => (
          <div key={s.key} ref={(el) => { cards.current[j] = el; }} className={`cap-card is-${s.key} is-pending`} aria-hidden>
            <div className="cap-card-head">
              <b>{String(j + 1).padStart(2, "0")}</b>
              <strong>{s.name}</strong>
              <span>{s.gear}</span>
              <time ref={(el) => { clocks.current[j] = el; }}>00:00.0</time>
            </div>
            <div className="cap-card-view">
              {s.key === "sight" && (
                <div className="cap-pov">
                  {close && <img ref={pov} src={asset("/v8/s4-pov-sm.webp")} alt="" decoding="async" />}
                  <i /><i /><i /><i />
                  <p><b />Rec</p>
                </div>
              )}
              {s.key === "sound" && (
                <div className="cap-wave">
                  <svg viewBox="0 0 1000 100" preserveAspectRatio="none"><line x1="0" x2="1000" y1="50" y2="50" /><path d={WAVE} /></svg>
                  <div ref={waveLit} className="is-lit"><svg viewBox="0 0 1000 100" preserveAspectRatio="none"><path d={WAVE} /></svg></div>
                </div>
              )}
              {s.key === "motion" && (
                <div className="cap-mot">
                  <svg className="cap-gyro" viewBox="-50 -50 100 100">
                    <circle r="44" className="is-faint" />
                    <g ref={gyro}>
                      <ellipse rx="40" ry="14" />
                      <ellipse rx="14" ry="40" className="is-faint" />
                      <path d="M40 0 L34 -6 M40 0 L46 -6" className="is-or" />
                      <circle cx="40" cy="0" r="3.5" className="is-dot" />
                    </g>
                    <circle r="3" className="is-dot" />
                  </svg>
                  <div className="cap-imu">
                    <svg viewBox="0 0 1000 100" preserveAspectRatio="none"><path d={IMU_R} /><path d={IMU_L} /></svg>
                    <div ref={imuLit} className="is-lit"><svg viewBox="0 0 1000 100" preserveAspectRatio="none"><path d={IMU_R} /><path d={IMU_L} /></svg></div>
                  </div>
                </div>
              )}
              {s.key === "touch" && (
                <div className="cap-dial">
                  <svg viewBox="0 0 120 74">
                    {Array.from({ length: 11 }, (_, i) => {
                      const a = Math.PI * (1 - i / 10);
                      return <line key={i} x1={60 + 41 * Math.cos(a)} y1={62 - 41 * Math.sin(a)} x2={60 + (i % 5 ? 45 : 47) * Math.cos(a)} y2={62 - (i % 5 ? 45 : 47) * Math.sin(a)} />;
                    })}
                    <path d="M10 62 A50 50 0 0 1 110 62" className="is-track" />
                    <path ref={dial} d="M10 62 A50 50 0 0 1 110 62" className="is-fill" pathLength={1} />
                    <g ref={needle}><line x1="60" y1="62" x2="60" y2="24" className="is-needle" /></g>
                    <circle cx="60" cy="62" r="3.5" className="is-dot" />
                    <text x="10" y="73">Light</text>
                    <text x="110" y="73" textAnchor="end">Firm</text>
                  </svg>
                </div>
              )}
              <div className="cap-bar">
                {EVENTS.map((e) => <u key={e} style={{ left: `${e * 100}%` }} />)}
                <i ref={(el) => { fills.current[j] = el; }} />
                <em ref={(el) => { heads.current[j] = el; }} />
              </div>
            </div>
          </div>
        ))}
        <div ref={syncLine} className="cap-sync" aria-hidden />

        {STEPS.map((name, i) => (
          <figure key={name} ref={(el) => { panels.current[i] = el; }} className="cap-panel" aria-hidden>
            {close && <img src={asset(`/v8/cap-step-${i + 1}.webp`)} alt="" decoding="async" />}
          </figure>
        ))}
        {STEPS.map((name, i) => (
          <p key={name} ref={(el) => { plabs.current[i] = el; }} className="cap-plab" aria-hidden><b>{String(i + 1).padStart(2, "0")}</b>{name}</p>
        ))}
        <div ref={brace} className="cap-brace" aria-hidden>
          <i />
          <span ref={slice}>A slice</span>
          <span ref={whole} className="is-w">The whole act</span>
        </div>
        <div ref={stamp} className="cap-stamp" aria-hidden>
          <svg viewBox="0 0 140 140">
            <defs><path id="cap-stamp-ring" d="M70 70m-51 0a51 51 0 1 1 102 0a51 51 0 1 1-102 0" /></defs>
            <circle cx="70" cy="70" r="66" />
            <circle cx="70" cy="70" r="37" className="is-in" />
            <text><textPath href="#cap-stamp-ring" textLength="316" lengthAdjust="spacing">{STAMP_TEXT}</textPath></text>
            <path d="M53 71l11 11 23-25" className="is-tick" />
          </svg>
        </div>
        </div>

        <div ref={text} className="cap-text">
          <p ref={kick} className="film-kicker">{CAPTURE.kicker}</p>
          <div className="cap-swap">
            <h2 ref={h2} id="cap-title" className="film-h2 cap-h2">
              {TITLE.map((l, i) => <span key={i} ref={(el) => { lines.current[i] = el; }}>{l} </span>)}
            </h2>
            <p ref={say} className="cap-say">
              {PHRASES.map((ph, i) => <span key={i} ref={(el) => { bits.current[i] = el; }}>{ph}</span>)}
            </p>
          </div>
        </div>
        <p ref={label} className="label cap-label">Illustrations · not a real dataset</p>
        </div>
      </div>
    </section>
  );
}
