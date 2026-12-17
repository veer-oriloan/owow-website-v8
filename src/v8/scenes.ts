/**
 * The film's choreography (V8, ink drawings on a dark drafting sheet): for a moment in time (t, seconds), the intro
 * clock (introT) and the scroll position (u, in screen heights), where every drawn layer sits and what every effect
 * is doing. All positions are in scene units (a 1600 x 900 frame).
 */
import type { Camera, Draw, Fx, Tex } from "./film";
import { NO_FX } from "./film";
import { ART, WORKER } from "./art-data";

/** loaded pictures by name: "hero-p0", "hero-p0-ink", "s2-parts-p3", ... */
export type Assets = Record<string, Tex | undefined>;
const ids = (k: keyof typeof ART) => ART[k].pieces.map((p) => p.id);
/** the pictures the opening needs before it can start; the rest load behind it */
export const FIRST = ids("hero").flatMap((id) => [id, `${id}-ink`]);
export const LATER = [...ids("s2-robot"), ...ids("s2-parts"), ...ids("s3-worker")].flatMap((id) => [id, `${id}-ink`]);

/** where fingertip meets gripper */
export const TOUCH: [number, number] = [800, 300];

/** scroll timeline, in screen heights */
export const U = {
  reach: [0, 1.0],          // the arms close the gap, the camera pushes in
  spark: [0.93, 1.02],      // the spark ignites
  ring: [1.0, 2.2],         // the ring grows; inside it, the machine view
  portal: [1.45, 2.3],      // the next scene opens inside the ring
  s2: [2.3, 3.5],           // where models break
  scan: [3.5, 4.15],        // scan line wipes to the next scene
  s3: [4.15, 5.3],          // real work, captured
  hand: [5.3, 7.1],         // the hand-over: the camera lifts off him and flies on to One capture (src/v8/flow.ts)
  end: 7.1,                 // the film is over; its sheet carries on under the rest of the page
} as const;

/** intro clock, in seconds after the pictures are ready */
export const INTRO = { draw: [0.15, 1.7], burn: [1.5, 3.1], reach: [0.2, 3.6], text: [2.8, 3.6], done: 3.6 } as const;

export const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const seg = (v: number, [a, b]: readonly [number, number]) => clamp01((v - a) / (b - a));
const inOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const inQuad = (t: number) => t * t;
const outCubic = (t: number) => 1 - (1 - t) ** 3;

type Piece = { id: string; box: readonly number[]; px: readonly number[] };
type Meta = { w: number; h: number; tip: readonly [number, number] };
/** place a layer so its tip lands on `tip`, at height h, turned by rot about the tip */
function byTip(m: Meta, h: number, tip: [number, number], rot = 0) {
  const w = h * (m.w / m.h);
  const ox = (m.tip[0] - 0.5) * w, oy = (m.tip[1] - 0.5) * h;
  const c = Math.cos(rot), s = Math.sin(rot);
  return { x: tip[0] - (ox * c - oy * s), y: tip[1] - (ox * s + oy * c), h, rot };
}
/** a point of a placed layer (0..1 of its picture) in scene units */
function layerPoint(m: { w: number; h: number }, p: { x: number; y: number; h: number; rot: number }, uv: readonly number[]) {
  const w = p.h * (m.w / m.h);
  const ox = (uv[0] - 0.5) * w, oy = (uv[1] - 0.5) * p.h;
  const c = Math.cos(p.rot), s = Math.sin(p.rot);
  return [p.x + ox * c - oy * s, p.y + ox * s + oy * c] as [number, number];
}
/** a drawing laid out in the scene (centre, height); where one of its pieces lands */
function inDrawing(d: { w: number; h: number }, at: { x: number; y: number; h: number }, pc: Piece) {
  const W = at.h * (d.w / d.h);
  return {
    x: at.x - W / 2 + (pc.box[0] + pc.box[2] / 2) * W,
    y: at.y - at.h / 2 + (pc.box[1] + pc.box[3] / 2) * at.h,
    h: pc.box[3] * at.h,
  };
}
const meta = (pc: Piece & { tip?: readonly number[] }): Meta => ({ w: pc.px[0], h: pc.px[1], tip: (pc.tip ?? [0.5, 0.5]) as [number, number] });

const [HAND_PC, ROBOT_PC] = ART.hero.pieces;
const HAND = meta(HAND_PC), ROBOT = meta(ROBOT_PC);
/** the hero drawing's scale in the scene (units per drawing pixel); the hand a little larger, so it runs off the left edge */
const K_HAND = 1.12, K_ROBOT = 1.0;
// ink on the sheet: a touch dimmer than paper-white, soft where a piece is cut by the drawing's edge
const LOOK = { tint: [0.93, 0.91, 0.88] as [number, number, number] };

export type Ui = {
  hero: number; heroLift: number; hint: number;
  words: number; wordsSpread: number;
  statement: number; statementP: number;
  capture: number; captureP: number;
};
/** the opening's drawing notes: a dimension line across the gap, and a callout on each arm */
export type Notes = {
  a: number;
  hTip: [number, number]; rTip: [number, number]; gap: number;
  hand: [number, number]; robot: [number, number];
  depth: number; cam: Camera;
};
export type Frame = {
  a: Draw[]; camA: Camera; b: Draw[] | null; camB: Camera; fx: Fx; ui: Ui;
  /** the technician's trace for the capture overlay (scene units, with the layer's depth), or null */
  trace: { pts: [number, number][]; depth: number; cam: Camera } | null;
  notes: Notes | null;
  /** how far through the hand-over to One capture (0 before it) */
  hand?: number;
};

/** 1. the reach: drawn in ink, the sheet burnt open, the two arms still closing in */
function reach(A: Assets, t: number, introT: number, u: number, still: boolean) {
  const k = inOut(seg(u, U.reach));
  const bob = still ? 0 : 1;
  const f = still ? 1 : outCubic(seg(introT, INTRO.reach));
  const gap = lerp(70, 2.5, k) + (1 - f) * 230;
  const hTip: [number, number] = [TOUCH[0] - gap, TOUCH[1] + Math.sin(t * 0.8) * 3 * bob + (1 - f) * 40];
  const rTip: [number, number] = [TOUCH[0] + gap, TOUCH[1] + Math.sin(t * 0.65 + 1.3) * 3 * bob - (1 - f) * 30];
  const human = byTip(HAND, HAND.h * K_HAND, hTip, Math.sin(t * 0.5) * 0.006 * bob + (1 - f) * 0.05);
  const robot = byTip(ROBOT, ROBOT.h * K_ROBOT, rTip, (1 - f) * 0.06 + Math.sin(t * 0.45 + 2) * 0.005 * bob);
  const draws: Draw[] = [
    { tex: A[HAND_PC.id], lines: A[`${HAND_PC.id}-ink`], ...human, depth: 0.55, ...LOOK, fade: [0.08, 0, 0, 0] },
    { tex: A[ROBOT_PC.id], lines: A[`${ROBOT_PC.id}-ink`], ...robot, depth: 0.6, ...LOOK, fade: [0, 0, 0.04, 0.06] },
  ];
  const push = inOut(seg(u, [0.05, 1.15]));
  const cam: Camera = {
    x: lerp(800, TOUCH[0], push), y: lerp(450, TOUCH[1], push),
    zoom: still ? 1 : lerp(1, 1.32, push) + 0.2 * seg(u, U.ring),
  };
  const notes = {
    hTip, rTip, gap: gap * 2,
    hand: layerPoint(HAND, human, [0.6, 0.06]), robot: layerPoint(ROBOT, robot, [0.27, 0.24]),
  };
  return { draws, cam, notes };
}

/** 2. where models break: the robot lets a gearbox housing fall; loose parts drift through the dark at every depth */
const R2 = ART["s2-robot"], P2 = ART["s2-parts"];
// the drawing laid out once in the scene (its pieces keep their place in it): centre and height
const R2_AT = { x: 1130, y: 455, h: 900 };
// the floating parts (n: which piece of the parts sheet): where each drifts, its height, depth (near ones big and
// soft), turn and spin, brightness
const FLOAT: { n: number; x: number; y: number; h: number; depth: number; rot: number; spin: number; blur?: number; dim: number }[] = [
  { n: 1, x: 240, y: 800, h: 330, depth: 1.35, rot: 0.3, spin: 0.3, blur: 2.6, dim: 0.5 },    // gear, near, soft
  { n: 3, x: 1300, y: 740, h: 120, depth: 0.5, rot: -0.2, spin: -0.3, dim: 0.85 },            // bearing
  { n: 4, x: 1420, y: 850, h: 230, depth: 1.3, rot: -0.5, spin: 0.25, blur: 2.4, dim: 0.5 },   // shaft, near, soft
  { n: 6, x: 1460, y: 560, h: 80, depth: 0.3, rot: 0.3, spin: 0.35, dim: 0.55 },              // bracket, far
  { n: 5, x: 690, y: 120, h: 90, depth: 0.28, rot: 0.6, spin: -0.4, dim: 0.5 },               // spring, far
  { n: 2, x: 1080, y: 820, h: 62, depth: 0.55, rot: 0.2, spin: 0.6, dim: 0.85 },              // nut
  { n: 0, x: 330, y: 115, h: 86, depth: 0.35, rot: -0.5, spin: 0.3, blur: 0.5, dim: 0.5 },     // bolt, far
];

function broken(A: Assets, t: number, p: number, still: boolean, portrait: boolean) {
  const bob = still ? 0 : 1;
  // scrolling lifts near things faster than far ones: the depth the page moves through
  const lift = (depth: number) => (0.5 - p) * (depth - 0.4) * 190;
  const draws: Draw[] = [];
  const floats = (near: boolean) => FLOAT.forEach((f, i) => {
    if ((f.depth > 0.6) !== near) return;
    const id = P2.pieces[f.n].id;
    draws.push({
      tex: A[id], lines: A[`${id}-ink`], ink: 0.8, depth: f.depth, h: f.h,
      x: f.x + Math.sin(t * 0.21 + i * 1.7) * 8 * bob, y: f.y + Math.sin(t * 0.33 + i) * 7 * bob + lift(f.depth),
      rot: f.rot + f.spin * (p - 0.5) + Math.sin(t * 0.27 + i) * 0.04 * bob,
      tint: [0.93 * f.dim, 0.91 * f.dim, 0.88 * f.dim], blur: f.blur ?? 0,
    });
  });
  floats(false); // far parts, behind the robot
  // the arm holds still; the housing falls away from its open gripper as you scroll, the bolts faster
  const [armPc, boxPc, ...boltPcs] = R2.pieces;
  const arm = inDrawing(R2, R2_AT, armPc);
  draws.push({ tex: A[armPc.id], lines: A[`${armPc.id}-ink`], ...arm, y: arm.y + lift(0.6) + Math.sin(t * 0.5) * 2 * bob, depth: 0.6, ...LOOK, fade: [0, 0, 0.03, 0] });
  const fall = (k: number) => Math.pow(p, 1.7) * k - 60 * (1 - p);
  const box = inDrawing(R2, R2_AT, boxPc);
  draws.push({ tex: A[boxPc.id], lines: A[`${boxPc.id}-ink`], x: box.x - 30 * p, y: box.y + fall(300) + lift(0.65), h: box.h, depth: 0.65, rot: -0.1 + p * 0.7, ...LOOK });
  boltPcs.forEach((pc, i) => {
    const b = inDrawing(R2, R2_AT, pc);
    draws.push({ tex: A[pc.id], lines: A[`${pc.id}-ink`], x: b.x - (i - 1) * 40 * p, y: b.y + fall(380 + i * 70) + lift(0.65), h: b.h, depth: 0.65, rot: p * (2 + i) * (i % 2 ? -1 : 1), ...LOOK });
  });
  floats(true); // near parts, in front, soft
  // on a phone the camera looks at the arm; on a wide screen the words take the left half
  return { draws, cam: { x: portrait ? 1040 : 820, y: 450, zoom: still ? 1 : lerp(1.12, 1.0, p) } as Camera };
}

/** 3. real work, captured: a technician at work, his body and hands traced as data, the head camera marked */
const WK_PC = ART["s3-worker"].pieces[0], WK = meta(WK_PC);
const WK_AT = { x: 1110, y: 470, h: 880 };
const BODY = ["camera", "head", "neck", "hip", "knee", "shoulderNear", "elbowNear", "wristNear", "shoulderFar", "elbowFar", "wristFar"] as const;
const HAND_BONES = (o: number): [number, number][] => ([
  [0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [0, 9], [9, 10], [10, 11], [11, 12],
  [0, 13], [13, 14], [14, 15], [15, 16], [0, 17], [17, 18], [18, 19], [19, 20], [5, 9], [9, 13], [13, 17],
] as [number, number][]).map(([a, b]) => [a + o, b + o]);
const BODY_BONES: [number, number][] = [[1, 2], [2, 3], [3, 4], [2, 5], [5, 6], [6, 7], [2, 8], [8, 9], [9, 10]];
/** the trace: points are the body (BODY order), then the near hand (21), then the far hand (21) */
export const TRACE = {
  count: BODY.length + 42,
  body: BODY.length,
  bodyBones: BODY_BONES.length,
  bones: [...BODY_BONES, ...HAND_BONES(BODY.length), ...HAND_BONES(BODY.length + 21)],
  /** points drawn as a ring, not a dot */
  rings: [0],
  labels: <{ at: number; text: string; short?: string; dx: number; dy: number; end: boolean }[]>[
    { at: 0, text: "Head camera · first-person view", short: "Head camera", dx: -34, dy: -26, end: true },
    { at: 4, text: "Body pose", dx: -36, dy: -18, end: true },
    { at: BODY.length + 21 + 8, text: "Hand pose · 2 × 21 joints", short: "Hand pose", dx: -22, dy: -18, end: true },
  ],
};

function captured(A: Assets, t: number, p: number, still: boolean, portrait: boolean) {
  const bob = still ? 0 : 1;
  const lift = (depth: number) => (0.5 - p) * (depth - 0.4) * 160;
  const w = WK_AT.h * (WK.w / WK.h);
  const place = { x: WK_AT.x, y: WK_AT.y + lift(0.55) + Math.sin(t * 0.6) * 1.5 * bob, h: WK_AT.h };
  const draws: Draw[] = [
    { tex: A[WK_PC.id], lines: A[`${WK_PC.id}-ink`], ...place, depth: 0.55, ...LOOK, fade: [0, 0, 0, 0.12] },
  ];
  const cam: Camera = { ...lastCam(portrait), zoom: still ? 1 : lerp(1.06, 1.0, p) };
  const uv = [...BODY.map((k) => WORKER.body[k]), ...WORKER.hands[0], ...WORKER.hands[1]];
  const pts = uv.map(([x, y]) => [place.x + (x - 0.5) * w, place.y + (y - 0.5) * WK_AT.h] as [number, number]);
  return { draws, cam, pts };
}

/** the film's camera on its last frame, where the page's camera lifts off for One capture (src/v8/flow.ts) */
export const lastCam = (portrait: boolean): Camera => ({ x: portrait ? 1000 : 820, y: 450, zoom: 1 });

/** h: how far through the hand-over to One capture (0..1); the frame holds still for the page's camera to move it */
export function frame(A: Assets, t: number, introT: number, u: number, still: boolean, portrait = false, h = 0): Frame {
  const R = reach(A, t, introT, u, still);
  const fx: Fx = { ...NO_FX, sparkAt: TOUCH, burnAt: TOUCH, guideAt: TOUCH };
  fx.guide = (still ? 1 : seg(introT, [2.4, 3.6])) * (1 - seg(u, [0.5, 0.95]));
  if (!still) {
    fx.blueprint = inOut(seg(introT, INTRO.draw));
    fx.burn = introT >= INTRO.burn[1] ? 1e4 : lerp(0, 1300, inQuad(seg(introT, INTRO.burn)));
  }
  fx.embers = still ? 0 : seg(introT, [2.0, 3.4]) * (1 - seg(u, [1.0, 1.6]));

  const ui: Ui = {
    hero: (still ? 1 : seg(introT, INTRO.text)) * (1 - seg(u, [0.05, 0.42])),
    heroLift: seg(u, [0.05, 0.42]),
    hint: (still ? 1 : seg(introT, INTRO.text)) * (1 - seg(u, [0, 0.12])),
    words: seg(u, [0.42, 0.85]) * (1 - seg(u, [1.02, 1.3])),
    wordsSpread: seg(u, [1.0, 1.3]),
    statement: seg(u, [2.15, 2.45]) * (1 - seg(u, [3.45, 3.62])),
    statementP: seg(u, [2.35, 3.3]),
    capture: seg(u, [4.05, 4.35]),
    captureP: seg(u, [4.2, 5.1]),
  };

  // 1 -> 2: spark, ring, machine view, portal
  if (u < U.portal[1]) {
    const sp = seg(u, U.spark);
    fx.spark = outCubic(sp) * (1 - 0.5 * seg(u, [1.02, 1.4])) * (1 - seg(u, [1.4, 1.85]));
    fx.flash = Math.max(0, 1 - Math.abs(u - 1.0) / 0.05) * 0.3;
    fx.ring = lerp(0, 2600, inQuad(seg(u, U.ring)));
    fx.machine = 1;
    const pp = seg(u, U.portal);
    fx.portal = lerp(0, 2600, inQuad(pp));
    if (fx.portal > 0) fx.ring = Math.max(fx.ring, fx.portal + 140);
    const B = pp > 0 ? broken(A, t, 0, still, portrait) : null;
    if (B) B.cam.zoom = still ? 1 : lerp(1.45, 1.14, outCubic(pp));
    // the drawing notes show once the intro has settled, until the closing words take over
    const na = (still ? 1 : seg(introT, [3.0, 3.6])) * (1 - seg(u, [0.3, 0.5]));
    const notes: Notes | null = na > 0.001 ? { a: na, ...R.notes, depth: 0.58, cam: R.cam } : null;
    return { a: R.draws, camA: R.cam, b: B?.draws ?? null, camB: B?.cam ?? R.cam, fx, ui, trace: null, notes };
  }

  // 2, then the scan to 3
  const p2 = seg(u, U.s2);
  const S2 = broken(A, t, p2, still, portrait);
  fx.embers = still ? 0 : 0.35;
  if (u < U.scan[0]) return { a: S2.draws, camA: S2.cam, b: null, camB: S2.cam, fx, ui, trace: null, notes: null };

  const p3 = seg(u, U.s3);
  const S3 = captured(A, t, p3, still, portrait);
  const trace = { pts: S3.pts, depth: 0.55, cam: S3.cam };
  if (u < U.scan[1]) {
    fx.scan = inOut(seg(u, U.scan)) * 1.08 - 0.02;
    return { a: S2.draws, camA: S2.cam, b: S3.draws, camB: S3.cam, fx, ui, trace, notes: null };
  }
  fx.embers = still ? 0 : 0.5;
  // the hand-over: the frame holds still (the page's camera lifts off it); only the embers settle
  if (h > 0) fx.embers *= 1 - seg(h, [0, 0.35]);
  return { a: S3.draws, camA: S3.cam, b: null, camB: S3.cam, fx, ui, trace, notes: null, hand: h };
}
