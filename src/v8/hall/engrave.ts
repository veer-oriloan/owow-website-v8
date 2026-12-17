/**
 * The hall's look: every surface is drawn as a white-ink engraving on black, live. Light decides how wide each
 * engraved line is (bright = wide lines, then cross-hatching; shadow = black), the lines follow each surface's form
 * (rings on the dome, flutes on the columns, courses on the walls), and their spacing stays the same on screen at any
 * distance. Walls get masonry joints, the floor gets the drafting grid, rounded things get an inked silhouette.
 * The floor's grid is the page's own drafting sheet (the same endless grid, placed on the floor where the page's camera
 * left it): while the page hands over to the hall (uSheet = 1) the floor is drawn exactly as the sheet, so the sheet
 * is the floor.
 */
import * as THREE from "three";

const rgb = (hex: number) => new THREE.Vector3(((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255);

/** shared by every material in the hall */
export const U = {
  uReveal: { value: 0 }, // 0 = nothing drawn, 1 = fully drawn
  uPx: { value: 6 }, // line pitch, device pixels
  uExposure: { value: 1 },
  uFogD: { value: 0.016 },
  uTime: { value: 0 },
  uInk: { value: rgb(0xeeede8) },
  uOrange: { value: rgb(0xff5a1f) },
  // the page's paper (film.ts PAPER), so the hall's floor and the sheet are one
  uBg: { value: new THREE.Vector3(0.034, 0.034, 0.038) },
  /** 1 while the floor stands in for the page's sheet: grid only, no engraving */
  uSheet: { value: 0 },
  /** the floor's own engraving, which comes in once the camera has tipped up (seen from high above it would shimmer) */
  uFloorHatch: { value: 1 },
  /** the page's sheet on the floor: sheet units from the floor's (x, z), a 2 x 2 matrix row by row, then an offset */
  uGridA: { value: new THREE.Vector4(125, 0, 0, 125) },
  uGridOff: { value: new THREE.Vector2() },
  /** where the engraving spreads out from, if it is drawn in (uReveal < 1): the forecourt */
  uOrigin: { value: new THREE.Vector3(0, 0, 13) },
};

/** what a surface is: kind (0 plain, 1 masonry, 3 floor grid), orange share, inked silhouette, ambient occlusion */
export const PLAIN = 0, MASON = 1, FLOOR = 3;

const COMMON = /* glsl */ `
uniform float uReveal; uniform float uPx; uniform float uExposure; uniform float uFogD; uniform float uTime;
uniform vec3 uInk; uniform vec3 uOrange; uniform vec3 uBg; uniform float uSheet; uniform float uFloorHatch; uniform vec4 uGridA; uniform vec2 uGridOff; uniform vec3 uOrigin;
float h13(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float vnoise(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h13(i), h13(i + vec3(1,0,0)), f.x), mix(h13(i + vec3(0,1,0)), h13(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h13(i + vec3(0,0,1)), h13(i + vec3(1,0,1)), f.x), mix(h13(i + vec3(0,1,1)), h13(i + vec3(1,1,1)), f.x), f.y), f.z);
}
// the drawing appears in patches, low parts first
// the engraving spreads out from the forecourt (uOrigin) like ink, its edge ragged
float revealAt(vec3 w, float k) {
  float d = length(w - uOrigin) + vnoise(w * 0.3) * 5.0;
  return smoothstep(d - 8.0, d, uReveal * k * 88.0);
}
float fogAt(vec3 w) { float d = length(cameraPosition - w); return exp(-pow(uFogD * d, 2.0)); }
`;

const HEAD = /* glsl */ `
varying vec3 vWPos; varying vec3 vWNrm; varying vec2 vHatch; varying vec4 vMat;
${COMMON}
// one family of engraved lines along iso-values of c, about uPx device pixels apart at any distance (two octaves,
// blended, so lines appear between lines as you come closer); w = the share of each gap the line fills
float hatchL(float c, float fw, float w) {
  float L = log2(max(fw, 1e-6) * uPx);
  float o = floor(L), f = L - o;
  float s0 = exp2(o), s1 = s0 * 2.0;
  float a0 = fw / s0, a1 = fw / s1;
  float h0 = abs(fract(c / s0 + 0.5) - 0.5), h1 = abs(fract(c / s1 + 0.5) - 0.5);
  float hw = 0.5 * w;
  float l0 = (1.0 - smoothstep(hw - a0, hw + a0, h0)) * smoothstep(0.0, a0 * 1.5, w);
  float l1 = (1.0 - smoothstep(hw - a1, hw + a1, h1)) * smoothstep(0.0, a1 * 1.5, w);
  return mix(l0, l1, f);
}
// the page's drafting sheet ruled on the floor: film.ts GRID (the same lines, at the same scale per axis: s, device px
// per sheet unit across lines of constant x, and of constant y), so the two are one wherever the camera stands
float hairF(float d, float s, float w) { return 1.0 - smoothstep(w * 0.5, w * 0.5 + 1.0, abs(d) * s); }
float sheetGrid(vec2 sc, vec2 s) {
  float v = 0.0, L = 25.0, sm = min(s.x, s.y);
  for (int i = 0; i < 6; i++) {
    float P = L * sm;
    float vis = smoothstep(6.0, 16.0, P), t = smoothstep(30.0, 90.0, P);
    if (vis > 0.0) {
      vec2 d = abs(fract(sc / L + 0.5) - 0.5) * L;
      float w = mix(0.6, 1.0, t);
      v = max(v, max(hairF(d.x, s.x, w), hairF(d.y, s.y, w)) * vis * mix(0.4, 1.0, t));
    }
    L *= 5.0;
  }
  return v;
}
// a thin ruled line every 'period' (masonry joints)
float ruled(float c, float period, float fw) {
  float d = abs(fract(c / period + 0.5) - 0.5) * period;
  return 1.0 - smoothstep(0.35 * fw, 1.2 * fw, d);
}
`;

const BODY = /* glsl */ `
  vec3 nn = normalize(vWNrm);
  vec3 vv = normalize(cameraPosition - vWPos);
  float lum = dot(outgoingLight, vec3(0.2126, 0.7152, 0.0722)) * vMat.w;
  float t = clamp(lum * uExposure, 0.0, 1.0);
  t *= 0.82 + 0.36 * vnoise(vWPos * 0.8);
  float fw1 = fwidth(vHatch.x), fw2 = fwidth(vHatch.y);
  float jit = (vnoise(vWPos * 1.9 + 7.3) - 0.5) * 0.035;
  // light sets the width of each engraved line: shadow is bare black, light is fine lines, highlights swell and cross
  float ink = hatchL(vHatch.x + jit, fw1, smoothstep(0.1, 1.0, t) * 0.6);
  ink = max(ink, hatchL(vHatch.y - jit, fw2, clamp((t - 0.7) * 1.5, 0.0, 0.4)));
  // masonry: courses and staggered joints
  float isMason = 1.0 - step(0.5, abs(vMat.x - 1.0));
  float fy = fwidth(vWPos.y);
  float course = floor(vWPos.y / 0.9);
  float joints = max(ruled(vWPos.y, 0.9, fy), ruled(vHatch.y + mod(course, 2.0) * 0.9, 1.8, fw2));
  ink = max(ink, isMason * joints * (0.1 + 0.4 * t));
  // rounded things get an inked silhouette
  float rim = 1.0 - abs(dot(nn, vv));
  ink = max(ink, step(0.5, vMat.z) * smoothstep(0.8, 0.96, rim) * 0.85);
  float drawn = revealAt(vWPos, 1.08) * fogAt(vWPos);
  // the floor: the page's drafting sheet, ruled into the stone (and, in the hand-over, the sheet itself)
  float isFloor = 1.0 - step(0.5, abs(vMat.x - 3.0));
  vec2 sc = vec2(dot(uGridA.xy, vWPos.xz), dot(uGridA.zw, vWPos.xz)) + uGridOff;
  float gS = sheetGrid(sc, 1.0 / max(vec2(length(vec2(dFdx(sc.x), dFdy(sc.x))), length(vec2(dFdx(sc.y), dFdy(sc.y)))), vec2(1e-6)));
  // (the grid is always there; the engraving draws itself in)
  float floorInk = mix(max(ink * drawn * uFloorHatch, gS * 0.26 * fogAt(vWPos)), gS * 0.085, uSheet);
  ink = mix(ink * drawn, floorInk, isFloor);
  vec3 inkCol = mix(uInk, uOrange, vMat.y);
  gl_FragColor = vec4(mix(uBg, inkCol, ink), 1.0);
`;

/** the engraved surface material: Lambert light (with shadows), then drawn as lines */
export function engraveMaterial() {
  const m = new THREE.MeshLambertMaterial({
    color: 0xffffff, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2,
  });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec2 aHatch; attribute vec4 aMat;\nvarying vec3 vWPos; varying vec3 vWNrm; varying vec2 vHatch; varying vec4 vMat;")
      .replace("#include <fog_vertex>", "#include <fog_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz; vWNrm = normalize(mat3(modelMatrix) * objectNormal); vHatch = aHatch; vMat = aMat;");
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", "#include <common>\n" + HEAD)
      .replace("#include <opaque_fragment>", BODY)
      .replace("#include <colorspace_fragment>", "")
      .replace("#include <tonemapping_fragment>", "");
  };
  m.customProgramCacheKey = () => "owow-engrave-1";
  return m;
}

/** inked contour lines (creases and outlines), drawn a little ahead of the hatching */
export function lineMaterial(color: "ink" | "orange", alpha = 0.8) {
  return new THREE.ShaderMaterial({
    uniforms: { ...U, uA: { value: alpha }, uO: { value: color === "orange" ? 1 : 0 } },
    vertexShader: /* glsl */ `varying vec3 vW; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `${COMMON} uniform float uA; uniform float uO; varying vec3 vW;
      void main() { float a = uA * revealAt(vW, 1.3) * fogAt(vW); gl_FragColor = vec4(mix(uInk, uOrange, uO), a); }`,
    transparent: true, depthWrite: false,
  });
}

/** a drawing on a panel (the industry plates): plain ink, its orange coming in as you face it */
export function drawingMaterial(ink: THREE.Texture, lit: THREE.Texture) {
  return new THREE.ShaderMaterial({
    uniforms: { ...U, uMapA: { value: ink }, uMapB: { value: lit }, uMix: { value: 0 } },
    vertexShader: /* glsl */ `varying vec2 vUv; varying vec3 vW; void main() { vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `${COMMON} uniform sampler2D uMapA; uniform sampler2D uMapB; uniform float uMix; varying vec2 vUv; varying vec3 vW;
      void main() {
        vec4 a = texture2D(uMapA, vUv), b = texture2D(uMapB, vUv);
        vec4 c = mix(a, b, uMix);
        float k = c.a * revealAt(vW, 1.0) * fogAt(vW);
        gl_FragColor = vec4(mix(uBg, c.rgb, k), 1.0);
      }`,
  });
}

/** light added on top: colour adds up, the canvas's alpha is left as it is (where the oculus opens onto the page) */
const ADD = {
  blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
  blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
} as const;

/** the shaft of light under the oculus: faint vertical streaks */
export function shaftMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { ...U, uA: { value: 1 } },
    vertexShader: /* glsl */ `varying vec2 vUv; varying vec3 vW; void main() { vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `${COMMON} uniform float uA; varying vec2 vUv; varying vec3 vW;
      void main() {
        float k = floor(vUv.x * 140.0);
        float s = h13(vec3(k, 3.0, 7.0));
        float x = fract(vUv.x * 140.0);
        float streak = smoothstep(0.5, 0.0, abs(x - 0.5)) * step(0.55, s) * (0.4 + 0.6 * h13(vec3(k, 1.0, 2.0)));
        float shimmer = 0.75 + 0.25 * sin(uTime * 0.7 + s * 30.0 + vUv.y * 4.0);
        float fade = smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.7, vUv.y);
        float a = streak * shimmer * fade * 0.16 * uA * revealAt(vW, 1.0) * fogAt(vW);
        gl_FragColor = vec4(uInk * a, 1.0);
      }`,
    transparent: true, depthWrite: false, side: THREE.DoubleSide, ...ADD,
  });
}

/** dust in the light */
export function dustMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { ...U, uSize: { value: 3 } },
    vertexShader: /* glsl */ `uniform float uTime; uniform float uSize; attribute float aSeed; varying float vA; varying vec3 vW;
      void main() {
        vec3 p = position;
        p.y = mod(p.y + uTime * (0.08 + 0.1 * aSeed), 19.0) + 1.4;
        p.x += sin(uTime * 0.3 + aSeed * 20.0) * 0.25; p.z += cos(uTime * 0.23 + aSeed * 13.0) * 0.25;
        vec4 w = modelMatrix * vec4(p, 1.0); vW = w.xyz;
        vec4 mv = viewMatrix * w; gl_Position = projectionMatrix * mv;
        gl_PointSize = uSize * (0.5 + aSeed) * (8.0 / max(1.0, -mv.z));
        vA = 0.35 + 0.65 * aSeed;
      }`,
    fragmentShader: /* glsl */ `${COMMON} varying float vA; varying vec3 vW;
      void main() { float d = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.15, d) * vA * fogAt(vW) * uReveal; gl_FragColor = vec4(uInk * a, 1.0); }`,
    transparent: true, depthWrite: false, ...ADD,
  });
}

/** the sky through the oculus: stars, faint rings, and the orange ring drawing itself */
export function skyMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { ...U, uRing: { value: 0 }, uWindow: { value: 0 } },
    vertexShader: /* glsl */ `varying vec2 vP; varying vec3 vW; void main() { vP = position.xy; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `${COMMON} uniform float uRing; uniform float uWindow; varying vec2 vP; varying vec3 vW;
      void main() {
        vec2 g = vP * 9.0; vec2 c = floor(g), f = fract(g) - 0.5;
        float h = h13(vec3(c, 4.0));
        float star = step(0.88, h) * smoothstep(0.09, 0.0, length(f - (vec2(h13(vec3(c, 1.0)), h13(vec3(c, 2.0))) - 0.5) * 0.6));
        star *= 0.5 + 0.5 * sin(uTime * 1.3 + h * 40.0);
        float r = length(vP), fr = fwidth(r);
        float rings = (1.0 - smoothstep(0.0, fr * 1.2, abs(fract(r * 1.6) - 0.5) * (1.0 / 1.6))) * 0.08;
        float ang = atan(vP.y, vP.x) / 6.28318 + 0.5;
        float ring = (1.0 - smoothstep(0.0, fr * 2.0 + 0.012, abs(r - 1.55))) * step(ang, uRing);
        float glow = exp(-pow((r - 1.55) * 3.2, 2.0)) * 0.35 * uRing;
        // the sky, then the ring's glow and the ring over it; as the camera rises the sky opens onto the page behind the
        // canvas (uWindow), leaving the ring (premultiplied colour)
        float w = 1.0 - uWindow;
        vec4 o = vec4((uBg + uInk * (star * 0.9 + rings) * uReveal) * w, w);
        float gA = clamp(glow * uReveal, 0.0, 1.0), rA = clamp(ring * uReveal, 0.0, 1.0);
        o = vec4(uOrange * gA, gA) + o * (1.0 - gA);
        o = vec4(uOrange * rA, rA) + o * (1.0 - rA);
        gl_FragColor = o;
      }`,
  });
}
