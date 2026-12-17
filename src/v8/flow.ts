/**
 * The page as one film, shot by one camera. Every scroll-driven part of the page shares three things:
 *  - one clock: a single animation frame runs, in order, the smooth scroll, every section, then the sheet, so a
 *    drawing and the sheet under it can never fall a frame apart;
 *  - one sheet: the drafting sheet (drawn by the film's renderer, fixed behind the whole page). Every section lies on
 *    it, each in its own place;
 *  - one camera: it looks down on the sheet, and between sections it really moves, in 3D: it cranes up, tilts, swings
 *    round, flies on and comes down over the next section. Nothing is added for a hand-over; the camera's move is the
 *    transition. The sheet, the drawings and each section's words are all drawn through the same camera (the sheet in
 *    WebGL, the sections as CSS matrix3d), so they stay registered at every angle.
 * Sections overlap: the next one starts while the last one is still pinned (a negative top margin), and for that
 * stretch of scroll both run at once. That stretch is the hand-over, and the camera's move.
 */

// ---- the screen's similarities and the camera's homographies --------------------------------------------------------
/** a similarity on the screen (CSS pixels): scale s, turn r (radians, clockwise on screen), then shift (x, y) */
export type Sim = { s: number; x: number; y: number; r?: number };
export const ID: Sim = { s: 1, x: 0, y: 0 };
const turn = (r: number, x: number, y: number): [number, number] => {
  if (!r) return [x, y];
  const c = Math.cos(r), s = Math.sin(r);
  return [x * c - y * s, x * s + y * c];
};
/** a then b... applied to a point: b first, then a */
export const comp = (a: Sim, b: Sim): Sim => {
  const ra = a.r ?? 0, [bx, by] = turn(ra, b.x, b.y), r = ra + (b.r ?? 0);
  return { s: a.s * b.s, x: a.x + a.s * bx, y: a.y + a.s * by, ...(r ? { r } : {}) };
};
export const inv = (a: Sim): Sim => {
  const r = a.r ?? 0, [x, y] = turn(-r, a.x, a.y);
  return { s: 1 / a.s, x: -x / a.s, y: -y / a.s, ...(r ? { r: -r } : {}) };
};
export const on = (a: Sim, x: number, y: number): [number, number] => {
  const [u, v] = turn(a.r ?? 0, x, y);
  return [a.x + a.s * u, a.y + a.s * v];
};

/** a 3 x 3 matrix, row by row: a homography of the plane (a picture of the sheet seen at an angle) */
export type M3 = number[];
export const I3: M3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
export function mul3(a: M3, b: M3): M3 {
  const o = new Array<number>(9);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) o[i * 3 + j] = a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j];
  return o;
}
export function inv3(m: M3): M3 {
  const [a, b, c, d, e, f, g, h, i] = m;
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g;
  const det = a * A + b * B + c * C || 1e-12;
  return [A / det, -(b * i - c * h) / det, (b * f - c * e) / det,
    B / det, (a * i - c * g) / det, -(a * f - c * d) / det,
    C / det, -(a * h - b * g) / det, (a * e - b * d) / det];
}
/** where a point goes: [x, y, w] (w <= 0: behind the camera) */
export function apply3(m: M3, x: number, y: number): [number, number, number] {
  const w = m[6] * x + m[7] * y + m[8];
  return [(m[0] * x + m[1] * y + m[2]) / w, (m[3] * x + m[4] * y + m[5]) / w, w];
}
export const simM = (m: Sim): M3 => {
  const r = m.r ?? 0, c = Math.cos(r) * m.s, s = Math.sin(r) * m.s;
  return [c, -s, m.x, s, c, m.y, 0, 0, 1];
};
const num = (v: number) => (Math.abs(v) < 1e-12 ? "0" : String(Number(v.toPrecision(9))));
/** a homography as a CSS transform (with transform-origin 0 0 on an element at the screen's top left) */
export function m3d(m: M3) {
  // scaled so the numbers stay moderate (a homography doesn't change when scaled by a positive number)
  const k = 1 / (Math.hypot(m[6] * 1000, m[7] * 1000, m[8]) || 1);
  const h = m.map((v) => v * k);
  return `matrix3d(${num(h[0])},${num(h[3])},0,${num(h[6])},${num(h[1])},${num(h[4])},0,${num(h[7])},0,0,1,0,${num(h[2])},${num(h[5])},0,${num(h[8])})`;
}
/** the same in device pixels (for WebGL), from CSS pixels */
export const devM = (m: M3, dpr: number): M3 => [m[0], m[1], m[2] * dpr, m[3], m[4], m[5] * dpr, m[6] / dpr, m[7] / dpr, m[8]];

/**
 * The camera over the sheet. It looks at the sheet point (x, y) (sheet units) at the middle of the screen, from d
 * units away; yaw turns it about the vertical (radians); tilt tips it from straight down (0) towards the horizon
 * (pi/2), looking ahead across the sheet.
 */
export type View = { x: number; y: number; d: number; yaw: number; tilt: number };
/** the lens: the screen's height spans this field of view (degrees), as in the hall */
export const FOV = 46;
export const focal = (vh: number, fov = FOV) => vh / 2 / Math.tan((fov * Math.PI) / 360);
/** the picture of the sheet this camera takes: sheet units to CSS pixels */
export function viewM(v: View, vw: number, vh: number): M3 {
  const f = focal(vh);
  const cy = Math.cos(v.yaw), sy = Math.sin(v.yaw), ct = Math.cos(v.tilt), st = Math.sin(v.tilt);
  const R = [cy, sy, 0], F = [st * sy, -st * cy, -ct], D = [-ct * sy, ct * cy, -st];
  const C = [v.x - v.d * F[0], v.y - v.d * F[1], -v.d * F[2]];
  const dot = (a: number[]) => a[0] * C[0] + a[1] * C[1] + a[2] * C[2];
  const w = [F[0], F[1], -dot(F)], X = [R[0], R[1], -dot(R)], Y = [D[0], D[1], -dot(D)];
  const cx = vw / 2, cyy = vh / 2;
  return [
    f * X[0] + cx * w[0], f * X[1] + cx * w[1], f * X[2] + cx * w[2],
    f * Y[0] + cyy * w[0], f * Y[1] + cyy * w[1], f * Y[2] + cyy * w[2],
    w[0], w[1], w[2],
  ];
}
/** the camera straight down that takes the same picture as a flat similarity of the sheet */
export function simView(m: Sim, vw: number, vh: number): View {
  const [x, y] = on(inv(m), vw / 2, vh / 2);
  return { x, y, d: focal(vh) / m.s, yaw: -(m.r ?? 0), tilt: 0 };
}

// ---- one clock ---------------------------------------------------------------------------------------------------
type Job = { order: number; fn: (now: number) => void };
const jobs: Job[] = [];
let raf = 0;
const loop = (now: number) => {
  raf = requestAnimationFrame(loop);
  for (let i = 0; i < jobs.length; i++) jobs[i].fn(now);
};
/** when each part runs within a frame (How we work runs after the hall: it is carried by the hall's camera) */
export const ORDER = { scroll: 0, reset: 5, section: 10, late: 12, sheet: 20 } as const;
export function onFrame(order: number, fn: (now: number) => void) {
  const job = { order, fn };
  jobs.push(job);
  jobs.sort((a, b) => a.order - b.order);
  if (!raf) raf = requestAnimationFrame(loop);
  return () => {
    const i = jobs.indexOf(job);
    if (i >= 0) jobs.splice(i, 1);
    if (!jobs.length && raf) { cancelAnimationFrame(raf); raf = 0; }
  };
}

// ---- one sheet ---------------------------------------------------------------------------------------------------
/**
 * The camera's picture of the sheet this frame: sheet units (the film's scene units; a fine grid cell is 25) to CSS
 * pixels. null until a section past the film has set it. show: false while something opaque covers the whole screen
 * (the hall), so the sheet needn't be drawn; every frame starts with it true.
 */
export const sheet = { h: null as M3 | null, show: true };

// ---- the hand-overs ----------------------------------------------------------------------------------------------
/**
 * How far through its hand-overs a section is, 0..1, from where it is on the page.
 * handIn: the stretch after its top reaches the top of the screen, while the section before is still pinned under it
 * (1 when it doesn't overlap the one before: reduced motion, or a fallback in its place).
 * handOut: the same stretch of the section after it (0 when that one doesn't overlap).
 */
export function handIn(el: Element | null | undefined) {
  if (!el) return 1;
  const len = overlap(el);
  if (len <= 1) return 1;
  return Math.min(1, Math.max(0, -el.getBoundingClientRect().top / len));
}
export function handOut(el: Element | null | undefined) {
  const next = el?.nextElementSibling;
  if (!next) return 0;
  const len = overlap(next);
  if (len <= 1) return 0;
  return Math.min(1, Math.max(0, -next.getBoundingClientRect().top / len));
}

const lens = new WeakMap<Element, { len: number; at: number }>();
let sized = 0;
if (typeof window !== "undefined") window.addEventListener("resize", () => { sized = performance.now(); });
/** the length of a section's hand-over in pixels: how far it is pulled up under the one before, less its pinned screen */
export function overlap(el: Element) {
  const known = lens.get(el);
  if (known && known.at > sized) return known.len;
  const m = -parseFloat(getComputedStyle(el).marginTop) || 0;
  const pin = el.firstElementChild as HTMLElement | null;
  const len = m > 0 ? Math.max(0, m - (pin ? pin.offsetHeight : window.innerHeight)) : 0;
  lens.set(el, { len, at: performance.now() });
  return len;
}

/**
 * A pinned section's own progress, 0..1, without its hand-overs: given its progress over the whole pinned scroll (p),
 * the scroll that is pinned (span, px), and how long it hands over in and out.
 */
export function core(p: number, span: number, inLen: number, outLen: number) {
  const len = span - inLen - outLen;
  return len > 1 ? Math.min(1, Math.max(0, (p * span - inLen) / len)) : p;
}

/** One capture's drawing: where his head camera is (drawing pixels) */
export const CAP_HEAD = [818, 160] as const;

// ---- where each section lies on the sheet -------------------------------------------------------------------------
/**
 * What each section tells the others about its framing (CSS pixels), set whenever its layout is measured:
 *  - filmEnd: the camera on the sheet at the film's last frame (sheet to screen)
 *  - capRest / capEnd: One capture's figure (drawing pixels to screen) at the start and the end of its own scroll
 *  - metStart: How we work's Fig. 3 (the same drawing) on its plate at the start; metMove: how its camera has moved
 *    by the end (screen to screen); metPlate: its plate on the screen at the end (plate units to screen)
 *  - metM, endM, endClip: set by the hall every frame of its hand-overs (its camera carries How we work's plate down
 *    to the forecourt, and the last screen in through the oculus): screen to screen, and the oculus's outline
 */
export const chain: {
  filmEnd?: Sim; capRest?: Sim; capEnd?: Sim; metStart?: Sim; metMove?: Sim; metPlate?: Sim;
  metM?: M3 | null; endM?: M3 | null; endClip?: string | null;
} = {};

/**
 * Where One capture lies on the sheet: seen from the film's last frame, its screen is turned a quarter round and lies
 * off to the right and a little ahead (so the camera swings round to it, a quarter turn, which leaves the grid square).
 */
export function capSheet(vw: number, vh: number): Sim | null {
  const F = chain.filmEnd;
  if (!F) return null;
  const r = Math.PI / 2, cx = vw / 2, cy = vh / 2;
  // the place, screen to screen in the film's last frame: a quarter turn about the middle, then off to the side
  const [ox, oy] = turn(r, -cx, -cy);
  const Q: Sim = { s: 1, r, x: cx + ox + vw * 0.5 + vh * 0.5 + vw * 0.16, y: cy + oy - vh * 0.42 };
  return comp(inv(Q), F);
}
/** One capture's sheet at the end of its own scroll */
export function capEndSheet(vw: number, vh: number) {
  const S = capSheet(vw, vh), R = chain.capRest, E = chain.capEnd;
  return S && R && E ? comp(comp(E, inv(R)), S) : null;
}
/** the hand-over to How we work: the figure set aside goes to Fig. 3 on the plate (screen to screen) */
export const toMethod = () => (chain.capEnd && chain.metStart ? comp(chain.metStart, inv(chain.capEnd)) : null);
/** How we work's sheet at the start and at the end of its own scroll */
export function metSheet(vw: number, vh: number) {
  const S = capEndSheet(vw, vh), h = toMethod();
  return S && h ? comp(h, S) : null;
}
export function metEndSheet(vw: number, vh: number) {
  const S = metSheet(vw, vh);
  return S && chain.metMove ? comp(chain.metMove, S) : null;
}
/** the last screen's sheet: centred, a cell 25 px */
export const endSheet = (vw: number, vh: number): Sim => ({ s: 1, x: vw / 2, y: vh / 2 });

// ---- the camera's moves between sections ---------------------------------------------------------------------------
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const sstep = (a: number, b: number, v: number) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };
/** an ease that starts and ends at rest (quintic smootherstep) */
const glide = (t: number) => { const x = clamp01(t); return x * x * x * (x * (x * 6 - 15) + 10); };
/** a hump: 0 at both ends, 1 at 'at', with no jolt at either end */
const hump = (t: number, at = 0.5) => {
  const x = clamp01(t), u = x < at ? x / at : (1 - x) / (1 - at);
  return u * u * (3 - 2 * u);
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** the nearest way round from angle a to angle b */
const toward = (a: number, b: number) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a));

/**
 * The film to One capture: the camera cranes up off the technician and tips forward to look across the sheet, swings
 * a quarter turn round as it flies on, sees One capture's page lying ahead, and comes down over it until it is flat.
 */
export function t1View(e: number, vw: number, vh: number): View | null {
  const A = chain.filmEnd, B = capSheet(vw, vh);
  if (!A || !B) return null;
  const a = simView(A, vw, vh), b = simView(B, vw, vh);
  const k = glide(sstep(0, 1, e));
  // the turn and the flight lag the climb a little, and settle before the camera comes down
  const kt = glide(sstep(0.12, 0.86, e));
  const up = hump(e, 0.42), tip = hump(e, 0.46);
  const yaw1 = toward(a.yaw, b.yaw);
  // the path bows out to the side, so the camera arcs round rather than sliding across
  const mx = lerp(a.x, b.x, kt), my = lerp(a.y, b.y, kt);
  const nx = -(b.y - a.y), ny = b.x - a.x, nl = Math.hypot(nx, ny) || 1, bow = 0.16 * Math.hypot(b.x - a.x, b.y - a.y) * hump(e, 0.5);
  return {
    x: mx + (nx / nl) * bow, y: my + (ny / nl) * bow,
    d: Math.exp(lerp(Math.log(a.d), Math.log(b.d), k)) * Math.exp(Math.log(2.35) * up),
    yaw: lerp(a.yaw, yaw1, kt),
    tilt: 0.92 * tip,
  };
}

/**
 * One capture to How we work: the camera pulls back and up off the figure, tipping forward and swinging a little to one
 * side as it rises, so the plate around the figure opens out in perspective; then it settles, flat, over the whole plate.
 */
export function t2View(e: number, vw: number, vh: number): View | null {
  const A = capEndSheet(vw, vh), B = metSheet(vw, vh);
  if (!A || !B) return null;
  const a = simView(A, vw, vh), b = simView(B, vw, vh);
  const k = glide(sstep(0, 1, e)), kx = glide(sstep(0.04, 0.92, e));
  return {
    x: lerp(a.x, b.x, kx), y: lerp(a.y, b.y, kx),
    d: Math.exp(lerp(Math.log(a.d), Math.log(b.d), k)) * Math.exp(Math.log(1.35) * hump(e, 0.55)),
    yaw: lerp(a.yaw, toward(a.yaw, b.yaw), k) - 0.32 * hump(e, 0.5),
    tilt: 0.72 * hump(e, 0.45),
  };
}

if (typeof window !== "undefined" && process.env.NODE_ENV !== "production") {
  (window as unknown as { __flow: unknown }).__flow = { sheet, chain }; // for local checks
}
