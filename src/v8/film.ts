/**
 * The scroll film's renderer (WebGL2), V8: ink drawings on a dark drafting sheet. Every scene is a stack of drawn
 * layers (cut-outs with their coverage in alpha) drawn into an off-screen picture; a final pass lays them over the
 * sheet (a grid drawn here, sharp at any size; in the opening also construction guides around the touch) and adds
 * the effects that join the scenes:
 *   - blueprint: only the white ink lines on black (the intro drawing itself in); each layer brings its ink
 *     (design/v8/tools/build.mjs), drawn with the same placement and parallax as the drawing
 *   - burn: a hole with a glowing ember edge that eats the black away and reveals the sheet and the orange
 *   - spark + ring: the flash where fingertip meets gripper, growing into a glowing ring
 *   - machine view: inside the ring the drawing and its sheet turn into orange lines, the world as a robot sees it
 *   - portal: inside a smaller radius the next scene shows through
 *   - scan: a glowing line that sweeps down; above it the next scene, just below it the machine view
 *   - embers drifting through the light
 * Positions are in scene units: every scene is laid out for a 1600 x 900 frame.
 * Between scenes the page's camera can also move in 3D (src/v8/flow.ts): then the whole frame, drawings and sheet, is
 * drawn through a homography (uM, the frame at rest to the screen now), so it lies on the sheet seen at an angle.
 */

export const SW = 1600, SH = 900;

export type Tex = { tex: WebGLTexture; w: number; h: number };
/** One layer: centre (x, y) and drawn height h in scene units; depth 0 (far) .. 1 (near) sets parallax. */
export type Draw = {
  tex: Tex | undefined; x: number; y: number; h: number; depth: number;
  a?: number; rot?: number;
  tint?: [number, number, number];          // colour multiplier, to sit a layer into the scene's light
  shade?: number;                           // 0..1 how much darker the layer gets towards its bottom
  fade?: [number, number, number, number];  // soft edges (0..1 of the picture): left, top, right, bottom
  blur?: number;                            // soften (mip levels), for out-of-focus near layers
  flip?: boolean;                           // mirror left-right
  lines?: Tex;                              // this layer's ink lines, for the intro drawing and the machine view
  ink?: number;                             // brightness of its lines (default 1)
  hole?: [number, number, number, number];  // a round hole wiped through it: centre x, y, radius, soft edge (device px)
};
export type Camera = { x: number; y: number; zoom: number };
export type Fx = {
  blueprint: number;            // 0..1 how much of the line drawing is drawn
  burn: number;                 // radius of the revealed picture (scene units); 1e4 = all of it
  burnAt: [number, number];
  spark: number;                // 0..1 flash
  sparkAt: [number, number];
  ring: number;                 // ring radius (scene units); 0 = none
  machine: number;              // 0..1 machine view inside the ring
  portal: number;               // radius inside which scene B shows
  scan: number;                 // 0..1 screen height of the scan line; < 0 = none
  embers: number;               // 0..1
  flash: number;                // 0..1 whole-frame white-gold bloom
  guide: number;                // 0..1 construction guides on the sheet (the opening)
  guideAt: [number, number];
};
export const NO_FX: Fx = {
  blueprint: 1, burn: 1e4, burnAt: [800, 450], spark: 0, sparkAt: [800, 450], ring: 0, machine: 0, portal: 0, scan: -1,
  embers: 0, flash: 0, guide: 0, guideAt: [800, 450],
};

const VERT_LAYER = `#version 300 es
layout(location=0) in vec2 p;
uniform vec4 uRect;      // x, y, w, h in pixels (top-left origin)
uniform float uRot;
uniform vec2 uView;
uniform mat3 uM;         // the camera's move: where the frame at rest is on the screen now (device px, homography)
out vec2 vUv;
void main() {
  vUv = vec2(p.x, p.y);
  vec2 c = uRect.xy + uRect.zw * 0.5;
  vec2 q = (p - 0.5) * uRect.zw;
  float s = sin(uRot), k = cos(uRot);
  q = vec2(q.x * k - q.y * s, q.x * s + q.y * k);
  vec3 h = uM * vec3(c + q, 1.0);
  // (in clip space with w = h.z, so the picture is drawn in true perspective)
  gl_Position = vec4(h.x / uView.x * 2.0 - h.z, h.z - h.y / uView.y * 2.0, 0.0, h.z);
}`;
const FRAG_LAYER = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uTex;
uniform float uAlpha, uShade, uBlur;
uniform vec3 uTint;
uniform vec4 uFade;
uniform vec4 uHole;
out vec4 o;
void main() {
  vec4 c = texture(uTex, vUv, uBlur);
  c.rgb *= uTint * mix(1.0, 1.0 - uShade, smoothstep(0.15, 1.0, vUv.y));
  float f = 1.0;
  if (uFade.x > 0.0) f *= smoothstep(0.0, uFade.x, vUv.x);
  if (uFade.y > 0.0) f *= smoothstep(0.0, uFade.y, vUv.y);
  if (uFade.z > 0.0) f *= smoothstep(0.0, uFade.z, 1.0 - vUv.x);
  if (uFade.w > 0.0) f *= smoothstep(0.0, uFade.w, 1.0 - vUv.y);
  if (uHole.z > 0.0) f *= smoothstep(uHole.z - uHole.w, uHole.z, length(gl_FragCoord.xy - uHole.xy));
  o = c * uAlpha * f;
}`;

/**
 * The drafting sheet's grid, an endless one: lines every 25 units, 125, 625, 3125 ... Each family is drawn as a fine
 * hairline while its lines are close together on screen and as a heavier rule once they are wide apart, and fades out
 * when it would crowd, so the sheet looks the same at any zoom and the camera can pull back or dive in forever.
 * grid(sc, s): sc in sheet units; s = pixels per unit across the lines of constant x, and of constant y (they differ
 * when the sheet is seen at an angle: lines going away from the camera crowd). The hall's floor uses the same grid.
 * scaleOf(sc): that s, from how fast sc changes from one pixel to the next. (hair() comes from the shader.)
 */
export const GRID = /* glsl */ `
vec2 scaleOf(vec2 sc) {
  return 1.0 / max(vec2(length(vec2(dFdx(sc.x), dFdy(sc.x))), length(vec2(dFdx(sc.y), dFdy(sc.y)))), vec2(1e-6));
}
float grid(vec2 sc, vec2 s) {
  float v = 0.0, L = 25.0, sm = min(s.x, s.y);
  for (int i = 0; i < 6; i++) {
    float P = L * sm;
    float vis = smoothstep(6.0, 16.0, P), t = smoothstep(30.0, 90.0, P);
    if (vis > 0.0) {
      vec2 d = abs(fract(sc / L + 0.5) - 0.5) * L;
      float w = mix(0.6, 1.0, t);
      v = max(v, max(hair(d.x, s.x, w), hair(d.y, s.y, w)) * vis * mix(0.4, 1.0, t));
    }
    L *= 5.0;
  }
  return v;
}`;

const VERT_FULL = `#version 300 es
layout(location=0) in vec2 p;
out vec2 vUv;
void main() { vUv = p; gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;

const FRAG_FINAL = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uA, uB, uC;   // scene A, scene B (drawings, coverage in alpha), scene A's ink lines
uniform vec2 uView;             // pixels
uniform vec3 uMap, uMapB;       // scene -> pixels for A and for B: offset x, offset y, scale (with camera applied)
uniform vec4 uFrame;            // the scene frame on screen in pixels: x0, y0, x1, y1 (drawings fade out beyond it)
uniform mat3 uMi;               // the camera's move, undone: where a pixel now was in the frame at rest
uniform float uTime;
uniform float uBlueprint, uBurn, uSpark, uRing, uMachine, uPortal, uScan, uFlash, uGuide;
uniform vec2 uBurnAt, uSparkAt, uGuideAt;
out vec4 o;

const vec3 OR = vec3(1.0, 0.353, 0.122);
const vec3 EMBER = vec3(1.0, 0.62, 0.30);
const vec3 HOT = vec3(1.0, 0.93, 0.80);
const vec3 PAPER = vec3(0.034, 0.034, 0.038);
const vec3 INK = vec3(0.96, 0.92, 0.85);

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * noise(p); p *= 2.03; a *= 0.5; } return s; }

// a thin line at distance d (scene units) from its centre, drawn w pixels wide at scale s (pixels per unit)
float hair(float d, float s, float w) { return 1.0 - smoothstep(w * 0.5, w * 0.5 + 1.0, abs(d) * s); }

// the drafting sheet (GRID, shared with the hall's floor): hairlines every 25 units, heavier rules every 125
${GRID}
vec3 sheet(vec2 sc, vec2 s, vec2 px) { return PAPER + (noise(px * 0.7) - 0.5) * 0.006 + INK * grid(sc, s) * 0.085; }

// construction guides around a point, as on a drawing: dash-dot centre lines with ticks, two dashed circles
float guides(vec2 sc, vec2 at, float s) {
  vec2 d = sc - at;
  vec2 along = mod(abs(d), 64.0);
  vec2 dashdot = step(along, vec2(40.0)) + step(vec2(46.0), along) * step(along, vec2(50.0));
  float fx = smoothstep(980.0, 260.0, abs(d.x)), fy = smoothstep(520.0, 160.0, abs(d.y));
  float cl = max(hair(d.y, s, 0.8) * dashdot.x * fx, hair(d.x, s, 0.8) * dashdot.y * fy);
  float tk = abs(fract(d.x / 25.0 + 0.5) - 0.5) * 25.0;
  float big = step(abs(fract(d.x / 125.0 + 0.5) - 0.5) * 125.0, 1.0);
  float ticks = hair(tk, s, 0.8) * step(abs(d.y), mix(5.0, 11.0, big)) * fx;
  float r = length(d), ang = atan(d.y, d.x);
  float c1 = hair(r - 150.0, s, 0.8) * step(0.35, fract(ang * 36.0 / 6.2832));
  float c2 = hair(r - 330.0, s, 0.8) * step(0.6, fract(ang * 72.0 / 6.2832));
  return max(max(cl, ticks), max(c1, c2 * 0.8));
}

void main() {
  vec2 px = vec2(vUv.x, 1.0 - vUv.y) * uView;          // top-left origin pixels
  vec3 qh = uMi * vec3(px, 1.0);
  vec2 q = qh.xy / qh.z;                                // where this pixel was in the frame at rest
  vec2 sc = (q - uMap.xy) / uMap.z;                     // scene units
  vec2 sv = qh.z > 0.0 ? scaleOf(sc) : vec2(0.0);
  vec2 uv = vUv;
  vec2 fe = min(q - uFrame.xy, uFrame.zw - q);
  float frame = smoothstep(0.0, 90.0, min(fe.x, fe.y));

  // scene A: the drawings over the sheet (and, in the opening, its construction guides)
  vec4 aa = texture(uA, uv) * frame;
  float gA = grid(sc, sv);
  vec3 paper = sheet(sc, sv, px) + INK * guides(sc, uGuideAt, uMap.z) * 0.17 * uGuide;
  vec3 a = aa.rgb + paper * (1.0 - aa.a);
  vec3 col = a;

  // --- machine view of A: its ink lines and the grid in orange, a ghost of the drawing underneath
  float line = texture(uC, uv).r * frame;
  vec3 machineA = a * 0.05 + OR * (line * 1.35 + gA * 0.45);

  // --- intro: the ink drawing, then the burn
  float n = fbm(sc * 0.006 + 3.1);
  // the drawing sweeps in from the left, with a ragged front
  float drawn = smoothstep(0.0, 0.12, uBlueprint * 1.15 - (sc.x / 1600.0 * 0.6 + n * 0.4));
  vec3 blue = INK * line * 1.1 * drawn;
  // the burn: a ragged hole, like paper catching fire from the gap between the hands; it lights the sheet
  float dB = length((sc - uBurnAt) * vec2(1.0, 1.35)) + (fbm(sc * 0.0055 + 7.0) - 0.5) * 300.0 + (noise(sc * 0.03) - 0.5) * 26.0;
  float inside = smoothstep(uBurn + 3.0, uBurn - 3.0, dB);
  float live = step(1.0, uBurn) * step(uBurn, 6000.0);
  float edgeB = exp(-max(dB - uBurn, (uBurn - dB) * 0.35) / 9.0) * live;
  float char = smoothstep(uBurn + 46.0, uBurn + 2.0, dB) * (1.0 - inside) * live;
  float sparkle = step(0.9, hash(floor(px / 2.5) + floor(uTime * 16.0))) * exp(-abs(dB - uBurn - 8.0) / 22.0) * live;
  col = mix(blue * (1.0 - char * 0.9), col, inside);
  col += mix(OR, HOT, edgeB * edgeB) * edgeB * 1.5 + mix(EMBER, HOT, 0.5) * sparkle * 1.6;

  // scene B, when a transition shows it: its drawings over its own sheet
  vec3 b = vec3(0.0);
  if (uPortal > 0.0 || uScan >= 0.0) {
    vec2 scB = (px - uMapB.xy) / uMapB.z;
    vec4 bb = texture(uB, uv) * frame;
    b = bb.rgb + sheet(scB, vec2(uMapB.z), px) * (1.0 - bb.a);
  }

  // --- ring, machine view, portal around the spark
  float r = length(sc - uSparkAt);
  float wob = (fbm(vec2(atan(sc.y - uSparkAt.y, sc.x - uSparkAt.x) * 3.0, uTime * 0.4)) - 0.5) * uRing * 0.16;
  float rr = r + wob;
  if (uRing > 0.0) {
    float inRing = smoothstep(uRing + 6.0, uRing - 6.0, rr);
    col = mix(col, machineA, inRing * uMachine);
    if (uPortal > 0.0) {
      float inPortal = smoothstep(uPortal + 10.0, uPortal - 10.0, rr);
      float pEdge = exp(-abs(rr - uPortal) / 14.0);
      col = mix(col, b, inPortal);
      col += OR * pEdge * 0.9;
    }
    float ringGlow = exp(-abs(rr - uRing) / (6.0 + uRing * 0.015));
    float ringSp = step(0.8, hash(floor(px / 2.5) + floor(uTime * 18.0))) * exp(-abs(rr - uRing) / 26.0);
    col += mix(EMBER, HOT, ringGlow) * (ringGlow * 1.8 + ringSp * 1.6);
  }

  // --- the spark: a hot core with a soft star of glare
  if (uSpark > 0.0) {
    vec2 d = sc - uSparkAt;
    float core = exp(-dot(d, d) / (60.0 + 900.0 * uSpark));
    float streak = exp(-abs(d.y) / (2.0 + 6.0 * uSpark)) * exp(-abs(d.x) / (90.0 + 600.0 * uSpark)) * 0.7
                 + exp(-abs(d.x) / (2.0 + 4.0 * uSpark)) * exp(-abs(d.y) / (50.0 + 260.0 * uSpark)) * 0.35;
    float halo = exp(-length(d) / (40.0 + 380.0 * uSpark)) * 0.5;
    col += HOT * (core * 2.2 + streak + halo) * uSpark;
  }

  // --- scan wipe: above the line the next scene; just below, the machine view; on the line, a glow
  if (uScan >= 0.0) {
    float y = px.y / uView.y;
    float wav = (fbm(vec2(px.x * 0.004, uTime * 0.3)) - 0.5) * 0.04;
    float dy = y - (uScan + wav);
    float band = smoothstep(0.0, 0.004, dy) * (1.0 - smoothstep(0.0, 0.22, dy));
    col = mix(col, machineA, band);
    col = mix(col, b, smoothstep(0.003, -0.003, dy));
    col += mix(OR, HOT, 0.4) * exp(-abs(dy) * uView.y / 3.0) * 1.4 + OR * exp(-abs(dy) * uView.y / 40.0) * 0.35;
  }

  col += HOT * uFlash * 0.85;

  // --- finish: vignette, grain
  vec2 v = vUv - 0.5;
  col *= 1.0 - dot(v, v) * 0.45;
  col += (hash(px + fract(uTime) * 91.0) - 0.5) * 0.02;
  o = vec4(max(col, 0.0), 1.0);
}`;

/**
 * the sheet alone, for the rest of the page after the film: paper, the grid, the same vignette and grain. uHi: from a
 * pixel back to the sheet (the camera's picture of the sheet, undone); beyond the horizon, bare paper
 */
const FRAG_SHEET = `#version 300 es
precision highp float;
in vec2 vUv;
uniform vec2 uView;
uniform mat3 uHi;
out vec4 o;
const vec3 PAPER = vec3(0.034, 0.034, 0.038);
const vec3 INK = vec3(0.96, 0.92, 0.85);
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float hair(float d, float s, float w) { return 1.0 - smoothstep(w * 0.5, w * 0.5 + 1.0, abs(d) * s); }
${GRID}
void main() {
  vec2 px = vec2(vUv.x, 1.0 - vUv.y) * uView;
  vec3 qh = uHi * vec3(px, 1.0);
  vec2 sc = qh.xy / qh.z;
  vec2 sv = scaleOf(sc);
  float g = qh.z > 0.0 ? grid(sc, sv) : 0.0;
  vec3 col = PAPER + (noise(px * 0.7) - 0.5) * 0.006 + INK * g * 0.085;
  vec2 v = vUv - 0.5;
  col *= 1.0 - dot(v, v) * 0.45;
  col += (hash(px) - 0.5) * 0.02;
  o = vec4(max(col, 0.0), 1.0);
}`;

/** embers: points that rise and drift through the light; additive */
const VERT_EMBER = `#version 300 es
uniform vec2 uView;
uniform vec3 uMap;
uniform mat3 uM;
uniform float uTime, uAmt;
out float vB;
float h(float n) { return fract(sin(n * 91.345) * 47453.5453); }
void main() {
  float i = float(gl_VertexID);
  float sp = 0.25 + h(i + 1.0) * 0.9;
  float t = uTime * sp * 0.06 + h(i + 2.0);
  float y = 1.0 - fract(t);
  float x = h(i + 3.0) + sin(uTime * 0.3 * sp + i) * 0.02 + (1.0 - y) * (h(i + 5.0) - 0.5) * 0.15;
  vec2 sc = vec2(x * 1700.0 - 50.0, y * 1000.0 - 50.0);
  vec3 hp = uM * vec3(uMap.xy + sc * uMap.z, 1.0);
  gl_Position = vec4(hp.x / uView.x * 2.0 - hp.z, hp.z - hp.y / uView.y * 2.0, 0.0, hp.z);
  float near = h(i + 7.0);
  gl_PointSize = (1.0 + near * near * 5.0) * uMap.z * 1.6;
  float flick = 0.6 + 0.4 * sin(uTime * (3.0 + h(i + 9.0) * 6.0) + i);
  vB = uAmt * flick * smoothstep(0.0, 0.15, y) * smoothstep(1.0, 0.75, y) * (0.35 + near * 0.65);
}`;
const FRAG_EMBER = `#version 300 es
precision mediump float;
in float vB;
out vec4 o;
void main() {
  vec2 d = gl_PointCoord - 0.5;
  float a = exp(-dot(d, d) * 18.0) * vB;
  o = vec4(vec3(1.0, 0.6, 0.28) * a, a);
}`;

function compile(gl: WebGL2RenderingContext, vs: string, fs: string) {
  const mk = (type: number, src: string) => {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? "shader");
    return s;
  };
  const p = gl.createProgram()!;
  gl.attachShader(p, mk(gl.VERTEX_SHADER, vs));
  gl.attachShader(p, mk(gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? "link");
  const u = new Proxy({} as Record<string, WebGLUniformLocation | null>, {
    get: (c, k: string) => (k in c ? c[k] : (c[k] = gl.getUniformLocation(p, k))),
  });
  return { p, u };
}

type Target = { fb: WebGLFramebuffer; tex: WebGLTexture };
/** a 3 x 3 matrix given row by row, as GLSL wants it (column by column) */
const cols = (m: number[]) => new Float32Array([m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]]);
const ID3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
function inverse(m: number[]) {
  const [a, b, c, d, e, f, g, h, i] = m;
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g, det = a * A + b * B + c * C || 1e-12;
  return [A / det, -(b * i - c * h) / det, (b * f - c * e) / det, B / det, (a * i - c * g) / det, -(a * f - c * d) / det,
    C / det, -(a * h - b * g) / det, (a * e - b * d) / det];
}

export class Film {
  readonly gl: WebGL2RenderingContext;
  private layer; private final; private ember; private sheetOnly;
  private quad: WebGLVertexArrayObject;
  private A: Target | null = null; private B: Target | null = null; private C: Target | null = null;
  private w = 1; private h = 1;
  private cache = new Map<string, Promise<Tex>>();

  constructor(private canvas: HTMLCanvasElement) {
    const gl = canvas.getContext("webgl2", { antialias: false, alpha: false, premultipliedAlpha: true, powerPreference: "high-performance" });
    if (!gl) throw new Error("WebGL2 unavailable");
    this.gl = gl;
    this.layer = compile(gl, VERT_LAYER, FRAG_LAYER);
    this.final = compile(gl, VERT_FULL, FRAG_FINAL);
    this.ember = compile(gl, VERT_EMBER, FRAG_EMBER);
    this.sheetOnly = compile(gl, VERT_FULL, FRAG_SHEET);
    this.quad = gl.createVertexArray()!;
    gl.bindVertexArray(this.quad);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  }

  /** Load a picture once (fetched as a blob so it works from any host). */
  load(url: string): Promise<Tex> {
    let p = this.cache.get(url);
    if (!p) {
      p = (async () => {
        const res = await fetch(url);
        if (!res.ok) throw new Error(`${url}: ${res.status}`);
        const obj = URL.createObjectURL(await res.blob());
        const img = new Image();
        img.decoding = "async";
        img.src = obj;
        try { await img.decode(); } finally { URL.revokeObjectURL(obj); }
        const gl = this.gl, tex = gl.createTexture()!;
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        return { tex, w: img.naturalWidth, h: img.naturalHeight };
      })();
      this.cache.set(url, p);
    }
    return p;
  }

  private target(old: Target | null): Target {
    const gl = this.gl;
    if (old) { gl.deleteFramebuffer(old.fb); gl.deleteTexture(old.tex); }
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, this.w, this.h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const fb = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    return { fb, tex };
  }

  resize(cssW: number, cssH: number, dpr: number) {
    const w = Math.max(1, Math.round(cssW * dpr)), h = Math.max(1, Math.round(cssH * dpr));
    if (w === this.w && h === this.h && this.A) return;
    this.w = w; this.h = h;
    this.canvas.width = w; this.canvas.height = h;
    this.A = this.target(this.A);
    this.B = this.target(this.B);
    this.C = this.target(this.C);
  }

  /**
   * How a scene maps to the screen: it covers the viewport on wide screens; on tall ones (phones) it shrinks until
   * the middle of the scene fits across, and sits in the upper part of the screen, leaving darkness below for words.
   */
  map(cam: Camera) {
    const tall = this.h > this.w;
    const cover = Math.max(this.w / SW, this.h / SH);
    const fit = Math.min(this.w / (tall ? 780 : 1100), this.h / 560);
    const base = Math.min(cover, fit);
    const lift = tall ? -(this.h - SH * base) * 0.3 : 0;     // move the picture up on phones
    const cy = this.h / 2 + lift;
    const s = base * cam.zoom;
    return { s, ox: this.w / 2 - cam.x * s, oy: cy - cam.y * s, base, cy };
  }

  /** Where a scene point at this depth lands on the canvas, in device pixels. */
  at(x: number, y: number, depth: number, cam: Camera, mouse: [number, number]): [number, number] {
    const m = this.map(cam);
    const z = m.base * Math.pow(cam.zoom, 0.55 + depth * 0.9);
    return [
      this.w / 2 + (x - cam.x) * z + mouse[0] * depth * 22 * (this.w / 1600),
      m.cy + (y - cam.y) * z + mouse[1] * depth * 14 * (this.w / 1600),
    ];
  }

  /**
   * The camera that puts scene point (x, y) of a layer at this depth on device pixel (X, Y), drawn at z device pixels
   * per scene unit (no mouse parallax).
   */
  camFor(x: number, y: number, depth: number, X: number, Y: number, z: number): Camera {
    const m = this.map({ x: 0, y: 0, zoom: 1 });
    const zoom = Math.pow(z / m.base, 1 / (0.55 + depth * 0.9));
    return { x: x - (X - this.w / 2) / z, y: y - (Y - m.cy) / z, zoom };
  }

  /** The drawn scale (device pixels per scene unit) of a layer at this depth. */
  scaleAt(depth: number, cam: Camera) {
    return this.map(cam).base * Math.pow(cam.zoom, 0.55 + depth * 0.9);
  }

  private drawScene(t: Target, draws: Draw[], cam: Camera, mouse: [number, number], lines = false, M = ID3) {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb);
    gl.viewport(0, 0, this.w, this.h);
    // transparent: the sheet shows wherever no drawing covers it
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(this.layer.p);
    gl.uniform2f(this.layer.u.uView, this.w, this.h);
    gl.uniformMatrix3fv(this.layer.u.uM, false, cols(M));
    const { base } = this.map(cam);
    for (const src of draws) {
      if ((src.a ?? 1) <= 0.001) continue;
      // the line pass draws each layer's line art in its place; its alpha (the silhouette) hides lines behind it
      const ink = src.ink ?? 1;
      const d: Draw = lines ? { ...src, tex: src.lines, tint: [ink, ink, ink], shade: 0, blur: 0 } : src;
      if (!d.tex) continue;
      // nearer layers zoom and drift more: the depth that makes it feel like a space, not a flat picture
      const z = base * Math.pow(cam.zoom, 0.55 + d.depth * 0.9);
      const hpx = d.h * z, wpx = hpx * (d.tex.w / d.tex.h);
      const [cx, cy] = this.at(d.x, d.y, d.depth, cam, mouse);
      // a negative width mirrors the picture
      if (d.flip) gl.uniform4f(this.layer.u.uRect, cx + wpx / 2, cy - hpx / 2, -wpx, hpx);
      else gl.uniform4f(this.layer.u.uRect, cx - wpx / 2, cy - hpx / 2, wpx, hpx);
      gl.uniform1f(this.layer.u.uRot, d.rot ?? 0);
      gl.uniform1f(this.layer.u.uAlpha, d.a ?? 1);
      const t = d.tint ?? [1, 1, 1], f = d.fade ?? [0, 0, 0, 0];
      gl.uniform3f(this.layer.u.uTint, t[0], t[1], t[2]);
      gl.uniform4f(this.layer.u.uFade, f[0], f[1], f[2], f[3]);
      const hole = d.hole;
      if (hole) gl.uniform4f(this.layer.u.uHole, hole[0], this.h - hole[1], hole[2], hole[3]);
      else gl.uniform4f(this.layer.u.uHole, 0, 0, 0, 0);
      gl.uniform1f(this.layer.u.uShade, d.shade ?? 0);
      gl.uniform1f(this.layer.u.uBlur, d.blur ?? 0);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, d.tex.tex);
      gl.uniform1i(this.layer.u.uTex, 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    gl.disable(gl.BLEND);
  }

  /**
   * Draw a frame: scene A (and B, when a transition shows it), then the effects. M: the page camera's move, if it is
   * moving (device pixels, the frame at rest to the screen now, row by row).
   */
  render(a: Draw[], camA: Camera, b: Draw[] | null, camB: Camera, fx: Fx, mouse: [number, number], time: number, M: number[] | null = null) {
    const gl = this.gl;
    if (!this.A || !this.B) return;
    const Mv = M ?? ID3;
    this.drawScene(this.A, a, camA, mouse, false, Mv);
    if (b) this.drawScene(this.B, b, camB, mouse, false, Mv);
    const wantLines = fx.blueprint < 1 || fx.burn < 1e4 || fx.ring > 0 || fx.scan >= 0;
    if (wantLines) this.drawScene(this.C!, a, camA, mouse, true, Mv);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.w, this.h);
    const F = this.final, m = this.map(camA);
    gl.useProgram(F.p);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.A.tex); gl.uniform1i(F.u.uA, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.B.tex); gl.uniform1i(F.u.uB, 1);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, this.C!.tex); gl.uniform1i(F.u.uC, 2);
    gl.uniform2f(F.u.uView, this.w, this.h);
    gl.uniform3f(F.u.uMap, m.ox, m.oy, m.s);
    const mb = this.map(camB);
    gl.uniform3f(F.u.uMapB, mb.ox, mb.oy, mb.s);
    gl.uniformMatrix3fv(F.u.uMi, false, cols(M ? inverse(M) : ID3));
    gl.uniform1f(F.u.uGuide, fx.guide);
    gl.uniform2f(F.u.uGuideAt, fx.guideAt[0], fx.guideAt[1]);
    // the drawn frame at rest (no zoom), for fading the letterbox on tall screens
    // (while the page's camera moves, the drawings are seen whole, lying on the sheet)
    const fw = SW * m.base, fh = SH * m.base, open = M ? 1e5 : 0;
    gl.uniform4f(F.u.uFrame, (this.w - fw) / 2 - open, m.cy - fh / 2 - open, (this.w + fw) / 2 + open, m.cy + fh / 2 + open);
    gl.uniform1f(F.u.uTime, time);
    gl.uniform1f(F.u.uBlueprint, fx.blueprint);
    gl.uniform1f(F.u.uBurn, fx.burn);
    gl.uniform2f(F.u.uBurnAt, fx.burnAt[0], fx.burnAt[1]);
    gl.uniform1f(F.u.uSpark, fx.spark);
    gl.uniform2f(F.u.uSparkAt, fx.sparkAt[0], fx.sparkAt[1]);
    gl.uniform1f(F.u.uRing, fx.ring);
    gl.uniform1f(F.u.uMachine, fx.machine);
    gl.uniform1f(F.u.uPortal, fx.portal);
    gl.uniform1f(F.u.uScan, fx.scan);
    gl.uniform1f(F.u.uFlash, fx.flash);
    gl.bindVertexArray(this.quad);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    if (fx.embers > 0.01) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.useProgram(this.ember.p);
      gl.uniform2f(this.ember.u.uView, this.w, this.h);
      gl.uniform3f(this.ember.u.uMap, m.ox, m.oy, m.s);
      gl.uniformMatrix3fv(this.ember.u.uM, false, cols(Mv));
      gl.uniform1f(this.ember.u.uTime, time);
      gl.uniform1f(this.ember.u.uAmt, fx.embers);
      gl.drawArrays(gl.POINTS, 0, 140);
      gl.disable(gl.BLEND);
    }
  }

  /**
   * Draw only the sheet, for the page after the film, as the camera sees it: H takes sheet units to CSS pixels (a
   * homography, row by row).
   */
  renderSheet(H: number[], dpr: number) {
    const gl = this.gl, P = this.sheetOnly;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.w, this.h);
    gl.useProgram(P.p);
    gl.uniform2f(P.u.uView, this.w, this.h);
    const Hd = [H[0] * dpr, H[1] * dpr, H[2] * dpr, H[3] * dpr, H[4] * dpr, H[5] * dpr, H[6], H[7], H[8]];
    gl.uniformMatrix3fv(P.u.uHi, false, cols(inverse(Hd)));
    gl.bindVertexArray(this.quad);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  /** The sheet camera a scene camera gives (CSS pixels): where the grid sits on screen. */
  sheetOf(cam: Camera, dpr: number) {
    const m = this.map(cam);
    return { s: m.s / dpr, x: m.ox / dpr, y: m.oy / dpr };
  }

  /** Free the GPU memory. The context itself stays usable (React may mount again on the same canvas). */
  dispose() {
    const gl = this.gl;
    for (const t of [this.A, this.B, this.C]) if (t) { gl.deleteFramebuffer(t.fb); gl.deleteTexture(t.tex); }
    this.A = this.B = this.C = null;
    for (const p of this.cache.values()) p.then((t) => gl.deleteTexture(t.tex)).catch(() => {});
    this.cache.clear();
    for (const prog of [this.layer, this.final, this.ember, this.sheetOnly]) gl.deleteProgram(prog.p);
  }
}
