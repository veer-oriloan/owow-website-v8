/**
 * The hall: a temple front, a vaulted gallery of columns, and a domed rotunda with an oculus, all built here in code
 * and drawn live as an engraving (see engrave.ts). The six industry drawings stand on pedestals down the gallery; the
 * orange robot arm stands on a plinth under the dome. Scroll drives one continuous camera move through it.
 * Units are metres. The gallery runs from z = 0 (the portal) to z = -42 (the arch into the rotunda).
 * It is one stretch of the page's film (src/v8/flow.ts). It begins looking straight down on the forecourt, high up,
 * where How we work's plate lies: the floor is ruled with the page's own grid and drawn exactly as the page's sheet,
 * so the sheet is the floor. The camera tips up and comes down to the temple front, the plate sliding away under it.
 * At the end the camera rises up the shaft of light, turning, through the oculus, whose sky opens onto the page
 * behind the canvas: the last screen, on a sheet above.
 * The page's DOM can't be drawn in here, so the camera says where things on the floor and on that sheet above are on
 * the screen (homographies), and the page draws them there.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { asset } from "@/lib/asset";
import { U, PLAIN, MASON, FLOOR, engraveMaterial, lineMaterial, drawingMaterial, shaftMaterial, dustMaterial, skyMaterial } from "./engrave";
import { T } from "./timeline";

type V3 = THREE.Vector3;
type Hatch = (p: V3, n: V3, uv: THREE.Vector2) => [number, number];
type Mat = [kind: number, orange: number, rim: number, ao: number];
const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

// ---- dimensions ------------------------------------------------------------------------------------------------
const NAVE_X = 6, WALL_X = 10, SPRING = 9.55, VAULT_R = 6, NAVE_END = -42;
const ROT_Z = -53, ROT_R = 11, DRUM_H = 12.5, OCULUS = 2.2;
const DOME_PHI0 = Math.asin(OCULUS / ROT_R);
const COL_Z = [-3, -9, -15, -21, -27, -33, -39];

/** the plates in the gallery, alternating sides, each turned to face you as you come up the nave */
export const PLATES = T.frames.map((p, i) => {
  const left = i % 2 === 0;
  return { i, p, left, x: left ? -4.5 : 4.5, z: -6 - 6 * i, ry: left ? 0.6 : -0.6 };
});
const PLATE_Y = 2.9;

// ---- geometry helpers ------------------------------------------------------------------------------------------
const P = v3(), N = v3(), UV = new THREE.Vector2();

/** bake hatch coordinates and surface flags into a geometry (positions already placed in the world) */
function finish(g: THREE.BufferGeometry, hatch: Hatch, mat: Mat) {
  const geo = g.index ? g.toNonIndexed() : g;
  if (!geo.attributes.normal) geo.computeVertexNormals();
  const pos = geo.attributes.position as THREE.BufferAttribute, nor = geo.attributes.normal as THREE.BufferAttribute;
  const uv = geo.attributes.uv as THREE.BufferAttribute | undefined, n = pos.count;
  const h = new Float32Array(n * 2), m = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    P.fromBufferAttribute(pos, i); N.fromBufferAttribute(nor, i);
    if (uv) UV.fromBufferAttribute(uv, i); else UV.set(0, 0);
    const [a, b] = hatch(P, N, UV);
    h[i * 2] = a; h[i * 2 + 1] = b; m.set(mat, i * 4);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", pos);
  out.setAttribute("normal", nor);
  out.setAttribute("aHatch", new THREE.BufferAttribute(h, 2));
  out.setAttribute("aMat", new THREE.BufferAttribute(m, 4));
  return out;
}

/** lines that read the form: horizontal courses on upright faces, lengthwise on level ones */
const autoH: Hatch = (p, n) => Math.abs(n.y) > 0.6 ? [p.z, p.x] : [p.y, Math.abs(n.x) > Math.abs(n.z) ? p.z : p.x];
/** round things: lines down the length (flutes), around for the cross-hatching */
const roundH = (around = 4): Hatch => (p, _n, uv) => [uv.x * around, p.y];
const floorH: Hatch = (p) => [p.z, p.x];

const STONE: Mat = [PLAIN, 0, 0, 1];
const STONE_RIM: Mat = [PLAIN, 0, 1, 1];
const WALL: Mat = [MASON, 0, 0, 0.82];
const RECESS: Mat = [PLAIN, 0, 0, 0.72];

function place(g: THREE.BufferGeometry, x: number, y: number, z: number, ry = 0, rx = 0, rz = 0) {
  const m = new THREE.Matrix4().compose(v3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, "YXZ")), v3(1, 1, 1));
  return g.applyMatrix4(m);
}
const box = (w: number, h: number, d: number, x: number, y: number, z: number, ry = 0, rz = 0, mat: Mat = STONE) =>
  finish(place(new THREE.BoxGeometry(w, h, d), x, y, z, ry, 0, rz), autoH, mat);

/** a rib of rectangular section swept along a path; 'into' points from the room toward the surface it sits on */
function rib(pts: V3[], into: V3[], side: V3[], w: number, d: number, closed = false, mat: Mat = STONE) {
  const pos: number[] = [], idx: number[] = [];
  pts.forEach((p, i) => {
    const a = into[i], s = side[i];
    const c = [
      p.clone().addScaledVector(s, -w / 2), p.clone().addScaledVector(s, w / 2),
      p.clone().addScaledVector(s, w / 2).addScaledVector(a, -d), p.clone().addScaledVector(s, -w / 2).addScaledVector(a, -d),
    ];
    c.forEach((v) => pos.push(v.x, v.y, v.z));
  });
  const n = pts.length, segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const i0 = i * 4, i1 = ((i + 1) % n) * 4;
    for (let k = 0; k < 4; k++) {
      const a0 = i0 + k, b0 = i0 + ((k + 1) % 4), a1 = i1 + k, b1 = i1 + ((k + 1) % 4);
      idx.push(a0, a1, b1, a0, b1, b0);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  const ng = g.toNonIndexed();
  ng.computeVertexNormals();
  return finish(ng, autoH, mat);
}

/** a fluted, slightly tapering column shaft */
function shaft(R0: number, H: number, flutes = 24) {
  const seg = flutes * 6, hs = 10, pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let j = 0; j <= hs; j++) {
    const v = j / hs, y = v * H, R = R0 * (1 - 0.12 * Math.pow(v, 1.5));
    for (let i = 0; i <= seg; i++) {
      const u = i / seg, th = u * Math.PI * 2, f = (u * flutes) % 1;
      const r = R * (1 - 0.05 * Math.sin(Math.PI * f));
      pos.push(Math.sin(th) * r, y, Math.cos(th) * r);
      uv.push(u, v);
    }
  }
  for (let j = 0; j < hs; j++) for (let i = 0; i < seg; i++) {
    const a = j * (seg + 1) + i, b = a + seg + 1;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

const lathe = (pts: [number, number][], seg = 48, start = 0, len = Math.PI * 2) =>
  new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg, start, len);

/** a whole column: plinth, moulded base, fluted shaft, capital, abacus. About 7.95 m tall. */
function column(x: number, z: number, y0 = 0) {
  const out: THREE.BufferGeometry[] = [];
  out.push(box(1.5, 0.35, 1.5, x, y0 + 0.175, z));
  out.push(finish(place(lathe([[0.7, 0], [0.7, 0.06], [0.66, 0.12], [0.62, 0.2], [0.6, 0.25]], 48), x, y0 + 0.35, z), roundH(4), STONE_RIM));
  out.push(finish(place(shaft(0.56, 6.6), x, y0 + 0.6, z), roundH(4), STONE_RIM));
  out.push(finish(place(lathe([[0.5, 0], [0.55, 0.06], [0.5, 0.1], [0.56, 0.2], [0.7, 0.33], [0.78, 0.45]], 48), x, y0 + 7.2, z), roundH(4), STONE_RIM));
  out.push(box(1.65, 0.3, 1.65, x, y0 + 7.8, z));
  return out;
}

/** a wall with an arched opening in it, of the given thickness (extruded toward -z from z0) */
function archWall(halfW: number, top: number, openHalf: number, spring: number, z0: number, depth: number) {
  const s = new THREE.Shape();
  s.moveTo(-halfW, 0); s.lineTo(-openHalf, 0); s.lineTo(-openHalf, spring);
  s.absarc(0, spring, openHalf, Math.PI, 0, true);
  s.lineTo(openHalf, 0); s.lineTo(halfW, 0); s.lineTo(halfW, top); s.lineTo(-halfW, top); s.lineTo(-halfW, 0);
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: 40 });
  g.translate(0, 0, z0 - depth);
  return finish(g, autoH, WALL);
}

/** the moulded band around an arch, on one face of its wall */
function archivolt(r: number, spring: number, z: number, toward: number, w = 0.5, d = 0.18) {
  const pts: V3[] = [], into: V3[] = [], side: V3[] = [];
  for (let i = 0; i <= 40; i++) {
    const th = (Math.PI * i) / 40;
    pts.push(v3(Math.cos(th) * r, spring + Math.sin(th) * r, z));
    into.push(v3(0, 0, toward)); side.push(v3(Math.cos(th), Math.sin(th), 0));
  }
  return rib(pts, into, side, w, d);
}

/** a small round boss in a coffer, facing along 'n' */
function rosette(p: V3, n: V3, r: number) {
  const g = new THREE.CylinderGeometry(r, r * 1.15, 0.12, 14);
  const q = new THREE.Quaternion().setFromUnitVectors(v3(0, 1, 0), n.clone().negate());
  g.applyMatrix4(new THREE.Matrix4().compose(p, q, v3(1, 1, 1)));
  return finish(g, autoH, STONE);
}

// ---- the building ----------------------------------------------------------------------------------------------
function buildHall() {
  const shell: THREE.BufferGeometry[] = [], cast: THREE.BufferGeometry[] = [], rot: THREE.BufferGeometry[] = [];

  // the floor, ruled with the drafting grid: the page's sheet, as far as the eye can see
  shell.push(finish(new THREE.PlaneGeometry(2400, 2400).rotateX(-Math.PI / 2).translate(0, 0, -30), floorH, [FLOOR, 0, 0, 0.62]));

  // the temple front: a step, six columns, entablature and pediment
  cast.push(box(28.5, 0.22, 4.2, 0, 0.11, 4.6));
  [-11.8, -7.2, -2.6, 2.6, 7.2, 11.8].forEach((x) => cast.push(...column(x, 4.6, 0.22)));
  cast.push(box(25.8, 0.72, 1.7, 0, 8.53, 4.6));
  cast.push(box(25.4, 0.55, 1.5, 0, 9.165, 4.6));
  cast.push(box(26.6, 0.3, 2.1, 0, 9.59, 4.6));
  {
    const tri = new THREE.Shape(); tri.moveTo(-12.9, 0); tri.lineTo(12.9, 0); tri.lineTo(0, 4.1); tri.lineTo(-12.9, 0);
    const g = new THREE.ExtrudeGeometry(tri, { depth: 1.1, bevelEnabled: false }); g.translate(0, 9.74, 4.0);
    cast.push(finish(g, autoH, STONE));
    const a = Math.atan2(4.1, 12.9), len = Math.hypot(12.9, 4.1) + 0.5;
    cast.push(box(len, 0.34, 1.9, -6.45, 9.74 + 2.05 + 0.1, 4.6, 0, a));
    cast.push(box(len, 0.34, 1.9, 6.45, 9.74 + 2.05 + 0.1, 4.6, 0, -a));
  }
  shell.push(finish(new THREE.PlaneGeometry(25.6, 5.4).rotateX(Math.PI / 2).translate(0, 8.17, 2.7), autoH, RECESS));

  // the portal wall and the wall into the rotunda, each with its arch
  cast.push(archWall(12.6, 16.5, 4.5, 8.6, 0, 1.2));
  cast.push(archivolt(4.75, 8.6, 0.02, -1), archivolt(4.75, 8.6, -1.22, 1));
  cast.push(archWall(10.4, 16.5, 4.0, 8.0, NAVE_END, 1.2));
  cast.push(archivolt(4.25, 8.0, NAVE_END + 0.02, -1), archivolt(4.25, 8.0, NAVE_END - 1.22, 1));

  // the colonnades and their entablatures
  for (const s of [-1, 1]) {
    COL_Z.forEach((z) => cast.push(...column(s * NAVE_X, z)));
    cast.push(box(1.25, 0.72, -NAVE_END, s * NAVE_X, 8.31, NAVE_END / 2));
    cast.push(box(1.05, 0.55, -NAVE_END, s * NAVE_X, 8.945, NAVE_END / 2));
    cast.push(box(1.7, 0.3, -NAVE_END, s * NAVE_X - s * 0.1, 9.37, NAVE_END / 2));

    // the aisle behind: a ceiling with beams, and a wall of blind arches between pilasters
    shell.push(finish(new THREE.PlaneGeometry(WALL_X - NAVE_X - 0.6, -NAVE_END).rotateX(Math.PI / 2).translate(s * (NAVE_X + WALL_X + 0.6) / 2, SPRING, NAVE_END / 2), autoH, RECESS));
    COL_Z.forEach((z) => shell.push(box(WALL_X - NAVE_X, 0.5, 0.55, s * (NAVE_X + WALL_X) / 2, SPRING - 0.25, z, 0, 0, RECESS)));
    shell.push(finish(new THREE.PlaneGeometry(-NAVE_END, SPRING).rotateY(-s * Math.PI / 2).translate(s * WALL_X, SPRING / 2, NAVE_END / 2), autoH, WALL));
    COL_Z.forEach((z) => shell.push(box(0.3, SPRING - 0.3, 1.2, s * (WALL_X - 0.15), (SPRING - 0.3) / 2, z)));
    for (let k = 0; k < COL_Z.length + 1; k++) {
      const zb = -k * 6, rr = 2.0, cy = 5.4;
      const pts: V3[] = [], into: V3[] = [], side: V3[] = [];
      pts.push(v3(s * (WALL_X - 0.02), 0, zb - rr)); into.push(v3(s, 0, 0)); side.push(v3(0, 0, 1));
      for (let i = 0; i <= 28; i++) {
        const th = Math.PI - (Math.PI * i) / 28;
        pts.push(v3(s * (WALL_X - 0.02), cy + Math.sin(th) * rr, zb + Math.cos(th) * rr));
        into.push(v3(s, 0, 0)); side.push(v3(0, Math.sin(th), Math.cos(th)));
      }
      pts.push(v3(s * (WALL_X - 0.02), 0, zb + rr)); into.push(v3(s, 0, 0)); side.push(v3(0, 0, 1));
      if (zb - rr > NAVE_END && zb + rr < 0) shell.push(rib(pts, into, side, 0.32, 0.14));
    }
  }

  // the coffered barrel vault over the gallery
  shell.push(finish(new THREE.CylinderGeometry(VAULT_R, VAULT_R, -NAVE_END, 72, 1, true, Math.PI / 2, Math.PI).rotateX(Math.PI / 2).translate(0, SPRING, NAVE_END / 2), (p, _n, uv) => [p.z, uv.x * 16], RECESS));
  for (let z = 0; z >= NAVE_END; z -= 3) {
    const pts: V3[] = [], into: V3[] = [], side: V3[] = [];
    for (let i = 0; i <= 36; i++) {
      const th = (Math.PI * i) / 36, c = Math.cos(th), s = Math.sin(th);
      pts.push(v3(c * VAULT_R, SPRING + s * VAULT_R, z)); into.push(v3(c, s, 0)); side.push(v3(0, 0, 1));
    }
    shell.push(rib(pts, into, side, 0.42, 0.34));
  }
  for (let j = 1; j < 8; j++) {
    const ph = (Math.PI * j) / 8, c = Math.cos(ph), s = Math.sin(ph);
    const a = v3(c * VAULT_R, SPRING + s * VAULT_R, 0), b = v3(c * VAULT_R, SPRING + s * VAULT_R, NAVE_END);
    shell.push(rib([a, b], [v3(c, s, 0), v3(c, s, 0)], [v3(-s, c, 0), v3(-s, c, 0)], 0.3, 0.26));
  }
  for (let z = -1.5; z > NAVE_END; z -= 3) for (let j = 0; j < 8; j++) {
    const ph = (Math.PI * (j + 0.5)) / 8, n = v3(Math.cos(ph), Math.sin(ph), 0);
    shell.push(rosette(v3(n.x * (VAULT_R - 0.06), SPRING + n.y * (VAULT_R - 0.06), z), n, 0.3));
  }

  // the rotunda: a drum (open toward the gallery), pilasters, cornices, and the coffered dome with its oculus
  const GAP = 0.4;
  rot.push(finish(new THREE.CylinderGeometry(ROT_R, ROT_R, DRUM_H, 120, 1, true, GAP, Math.PI * 2 - 2 * GAP).translate(0, DRUM_H / 2, ROT_Z),
    (p, _n, uv) => [p.y, uv.x * (Math.PI * 2 - 2 * GAP) * ROT_R], WALL));
  for (let k = 0; k < 10; k++) {
    const th = GAP + ((Math.PI * 2 - 2 * GAP) * (k + 0.5)) / 10;
    rot.push(box(1.1, DRUM_H - 1.2, 0.35, Math.sin(th) * (ROT_R - 0.17), (DRUM_H - 1.2) / 2, ROT_Z + Math.cos(th) * (ROT_R - 0.17), th));
  }
  for (const [y, h, d] of [[DRUM_H - 1.2, 0.5, 0.55], [DRUM_H - 0.45, 0.45, 0.8], [5.2, 0.32, 0.4]] as const) {
    rot.push(finish(lathe([[ROT_R, 0], [ROT_R - d, 0], [ROT_R - d, h], [ROT_R, h]], 120, GAP, Math.PI * 2 - 2 * GAP).translate(0, y, ROT_Z), autoH, STONE));
  }
  const domeC = v3(0, DRUM_H, ROT_Z), domeLen = Math.PI / 2 - DOME_PHI0;
  rot.push(finish(new THREE.SphereGeometry(ROT_R, 112, 30, 0, Math.PI * 2, DOME_PHI0, domeLen).translate(domeC.x, domeC.y, domeC.z),
    (_p, _n, uv) => [(DOME_PHI0 + (1 - uv.y) * domeLen) * ROT_R, uv.x * 128], RECESS));
  const sph = (ph: number, al: number, r = ROT_R) => v3(Math.sin(ph) * Math.cos(al), Math.cos(ph), Math.sin(ph) * Math.sin(al)).multiplyScalar(r).add(domeC);
  const radial = (ph: number, al: number) => v3(Math.sin(ph) * Math.cos(al), Math.cos(ph), Math.sin(ph) * Math.sin(al));
  const MER = 28, RINGS = 5;
  const ringPh = Array.from({ length: RINGS + 1 }, (_, r) => DOME_PHI0 + (domeLen * r) / RINGS);
  for (let k = 0; k < MER; k++) {
    const al = (Math.PI * 2 * k) / MER, pts: V3[] = [], into: V3[] = [], side: V3[] = [];
    for (let i = 0; i <= 24; i++) {
      const ph = DOME_PHI0 + (domeLen * i) / 24;
      pts.push(sph(ph, al)); into.push(radial(ph, al)); side.push(v3(-Math.sin(al), 0, Math.cos(al)));
    }
    rot.push(rib(pts, into, side, 0.44, 0.42));
  }
  ringPh.forEach((ph, r) => {
    const pts: V3[] = [], into: V3[] = [], side: V3[] = [];
    for (let i = 0; i < 112; i++) {
      const al = (Math.PI * 2 * i) / 112;
      pts.push(sph(ph, al)); into.push(radial(ph, al));
      side.push(v3(Math.cos(ph) * Math.cos(al), -Math.sin(ph), Math.cos(ph) * Math.sin(al)));
    }
    rot.push(rib(pts, into, side, r === 0 ? 0.7 : 0.46, r === 0 ? 0.7 : 0.42, true));
  });
  for (let r = 0; r < RINGS; r++) for (let k = 0; k < MER; k++) {
    const ph = (ringPh[r] + ringPh[r + 1]) / 2, al = (Math.PI * 2 * (k + 0.5)) / MER;
    rot.push(rosette(sph(ph, al, ROT_R - 0.07), radial(ph, al), 0.12 + 0.3 * Math.sin(ph)));
  }
  rot.push(finish(new THREE.CylinderGeometry(OCULUS, OCULUS, 1.4, 64, 1, true).translate(0, domeC.y + ROT_R * Math.cos(DOME_PHI0) + 0.6, ROT_Z), roundH(16), STONE));

  // the plinth the arm stands on
  rot.push(finish(place(lathe([[0, 0], [1.75, 0], [1.75, 0.22], [1.55, 0.3], [1.42, 0.38], [1.42, 1.08], [1.56, 1.16], [1.64, 1.3], [0, 1.3]], 64), 0, 0, ROT_Z), roundH(8), STONE_RIM));

  // the plates' pedestals and frames
  PLATES.forEach((pl) => {
    const parts: [number, number, number, number, number, number][] = [
      [1.8, 0.2, 0.95, 0, 0.1, 0], [1.5, 1.3, 0.72, 0, 0.85, 0], [1.7, 0.14, 0.86, 0, 1.57, 0],
      [2.74, 0.17, 0.24, 0, PLATE_Y + 1.285, 0], [2.74, 0.17, 0.24, 0, PLATE_Y - 1.285, 0],
      [0.17, 2.74, 0.24, -1.285, PLATE_Y, 0], [0.17, 2.74, 0.24, 1.285, PLATE_Y, 0],
      [2.45, 2.45, 0.06, 0, PLATE_Y, -0.07],
    ];
    const m = new THREE.Matrix4().compose(v3(pl.x, 0, pl.z), new THREE.Quaternion().setFromAxisAngle(v3(0, 1, 0), pl.ry), v3(1, 1, 1));
    parts.forEach(([w, h, d, x, y, z]) => cast.push(finish(new THREE.BoxGeometry(w, h, d).translate(x, y, z).applyMatrix4(m), autoH, STONE)));
  });

  return { shell: mergeGeometries(shell), cast: mergeGeometries(cast), rot: mergeGeometries(rot) };
}

// ---- the robot arm ---------------------------------------------------------------------------------------------
type Arm = { root: THREE.Group; j: THREE.Group[]; fingers: THREE.Object3D[] };
export type Pose = [j1: number, j2: number, j3: number, j4: number, j5: number, grip: number];

function buildArm(mat: THREE.Material, inkLine: THREE.Material, orangeLine: THREE.Material): Arm {
  const root = new THREE.Group();
  const part = (g: THREE.BufferGeometry, orange: boolean, parent: THREE.Object3D, hatch: Hatch = autoH) => {
    const geo = finish(g, hatch, [PLAIN, orange ? 1 : 0, 1, 1]);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo, 28), orange ? orangeLine : inkLine));
    parent.add(mesh);
    return mesh;
  };
  const axisX = (g: THREE.BufferGeometry) => g.rotateZ(Math.PI / 2);
  part(lathe([[0, 0], [0.5, 0], [0.5, 0.08], [0.44, 0.14], [0.42, 0.24], [0, 0.24]], 48), false, root, roundH(4));
  const j1 = new THREE.Group(); j1.position.y = 0.24; root.add(j1);
  part(new THREE.CylinderGeometry(0.34, 0.37, 0.34, 48).translate(0, 0.17, 0), true, j1, roundH(4));
  part(new RoundedBoxGeometry(0.62, 0.5, 0.68, 3, 0.07).translate(0, 0.55, 0), true, j1);
  const j2 = new THREE.Group(); j2.position.y = 0.62; j1.add(j2);
  part(axisX(new THREE.CylinderGeometry(0.23, 0.23, 0.8, 40)), false, j2, roundH(4));
  part(new RoundedBoxGeometry(0.3, 1.1, 0.34, 3, 0.08).translate(0, 0.55, 0), true, j2);
  const cable = new THREE.CatmullRomCurve3([v3(0.05, 0.05, -0.24), v3(0.06, 0.4, -0.36), v3(0.06, 0.8, -0.32), v3(0.05, 1.1, -0.2)]);
  part(new THREE.TubeGeometry(cable, 24, 0.035, 8), false, j2);
  const j3 = new THREE.Group(); j3.position.y = 1.1; j2.add(j3);
  part(axisX(new THREE.CylinderGeometry(0.19, 0.19, 0.54, 40)), false, j3, roundH(4));
  part(new RoundedBoxGeometry(0.24, 0.95, 0.26, 3, 0.07).translate(0, 0.475, 0), true, j3);
  const j4 = new THREE.Group(); j4.position.y = 0.95; j3.add(j4);
  part(axisX(new THREE.CylinderGeometry(0.12, 0.12, 0.32, 32)), false, j4, roundH(4));
  const j5 = new THREE.Group(); j4.add(j5);
  part(new THREE.CylinderGeometry(0.1, 0.1, 0.14, 32).translate(0, 0.12, 0), false, j5, roundH(4));
  part(new THREE.BoxGeometry(0.36, 0.08, 0.16).translate(0, 0.22, 0), false, j5);
  const fingers = [-1, 1].map((s) => {
    const f = new THREE.Group(); f.position.set(s * 0.08, 0.26, 0); j5.add(f);
    part(new THREE.BoxGeometry(0.05, 0.24, 0.1).translate(0, 0.12, 0), false, f);
    part(new THREE.BoxGeometry(0.06, 0.05, 0.11).translate(-s * 0.005, 0.22, 0), true, f);
    return f;
  });
  return { root, j: [j1, j2, j3, j4, j5], fingers };
}

function setPose(a: Arm, [j1, j2, j3, j4, j5, g]: Pose) {
  a.j[0].rotation.y = j1; a.j[1].rotation.x = j2; a.j[2].rotation.x = j3; a.j[3].rotation.x = j4; a.j[4].rotation.y = j5;
  a.fingers[0].position.x = -(0.05 + g); a.fingers[1].position.x = 0.05 + g;
}

// seen side-on, so the bends read. rest: folded, head bowed to the floor; reach: turned three-quarters to you,
// forearm level, hand open; up: straightened, reaching for the oculus
const REST: Pose = [-0.86, -0.38, 2.15, 0.95, 0, 0.0];
const REACH: Pose = [-0.05, 0.42, 0.98, -0.18, 0, 0.075];
const UP: Pose = [-0.69, -0.12, 0.32, 0.16, 0.4, 0.075];

// ---- the camera's path -----------------------------------------------------------------------------------------
type Key = { p: number; pos: [number, number, number]; at: [number, number, number]; fov: number };
const KEYS: Key[] = [
  { p: 0.0, pos: [0, 3.6, 27], at: [0, 6.2, -10], fov: 46 },
  { p: 0.075, pos: [0, 2.9, 13], at: [0, 4.2, -20], fov: 48 },
  { p: 0.12, pos: [0, 2.55, 3.5], at: [0, 3.4, -30], fov: 50 },
  ...PLATES.map((pl): Key => ({ p: pl.p, pos: [pl.left ? 0.7 : -0.7, 2.45, pl.z + 6.6], at: [pl.x * 0.68, 2.9, pl.z - 1.6], fov: 50 })),
  { p: 0.6, pos: [0, 2.55, -33.5], at: [0, 3.4, ROT_Z], fov: 50 },
  { p: 0.665, pos: [0, 2.45, -42.6], at: [0, 3.3, ROT_Z], fov: 52 },
  { p: 0.72, pos: [4.6, 2.5, -46.0], at: [-1.5, 3.3, -51.6], fov: 50 },
  { p: 0.79, pos: [3.7, 2.7, -47.2], at: [-1.3, 3.7, -52.0], fov: 50 },
  { p: 0.86, pos: [3.6, 1.95, -48.6], at: [0, 8.6, ROT_Z], fov: 56 },
  { p: 0.93, pos: [3.2, 1.6, -50.2], at: [0, DRUM_H + ROT_R, ROT_Z], fov: 60 },
  { p: 1.0, pos: [3.0, 1.55, -50.5], at: [0, DRUM_H + ROT_R, ROT_Z], fov: 60 },
];
const ANG = KEYS.map((k) => {
  const dx = k.at[0] - k.pos[0], dy = k.at[1] - k.pos[1], dz = k.at[2] - k.pos[2];
  return { yaw: Math.atan2(-dx, -dz), pitch: Math.atan2(dy, Math.hypot(dx, dz)) };
});
const cr = (a: number, b: number, c: number, d: number, t: number) =>
  0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (-a + 3 * b - 3 * c + d) * t * t * t);
function along(p: number, get: (i: number) => number) {
  let i = 0;
  while (i < KEYS.length - 2 && p > KEYS[i + 1].p) i++;
  const k0 = KEYS[i], k1 = KEYS[i + 1];
  let u = Math.min(1, Math.max(0, (p - k0.p) / (k1.p - k0.p)));
  u = u + 0.55 * (u * u * (3 - 2 * u) - u); // ease into and out of each key a little: the camera lingers at each plate
  const g = (j: number) => get(Math.min(KEYS.length - 1, Math.max(0, j)));
  return cr(g(i - 1), g(i), g(i + 1), g(i + 2), u);
}
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const sm = (a: number, b: number, v: number) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const mixPose = (a: Pose, b: Pose, t: number) => a.map((v, i) => v + (b[i] - v) * t) as Pose;

// ---- the world -------------------------------------------------------------------------------------------------
const TOP_Y = DRUM_H + ROT_R * Math.cos(DOME_PHI0);
/** the last screen lies on a sheet above the dome; the camera ends looking straight up at it from here */
const END_Y = TOP_Y + 4.2, SKY_Y = END_Y + 9;
const glide = (t: number) => { const x = clamp01(t); return x * x * x * (x * (x * 6 - 15) + 10); };
const hump = (t: number) => { const x = clamp01(t), u = x < 0.5 ? x * 2 : (1 - x) * 2; return u * u * (3 - 2 * u); };

export type HallFrame = {
  p: number; time: number; px: number; py: number;
  /** coming in from the page: 0 = straight down over How we work's plate on the forecourt, 1 = at the temple front */
  come: number;
  /**
   * that first look: straight down over floor point (x0, z0) from h0 metres up; and the page's sheet on the floor
   * (sheet units from the floor's x, z: a 2 x 2 matrix row by row, and an offset), so its grid lines fall where the
   * page's did
   */
  top?: { x0: number; z0: number; h0: number; grid: [number, number, number, number]; off: [number, number] };
  /** going on to the end: 0 = under the oculus, 1 = risen through it, looking straight up at the last screen */
  go: number;
};
/**
 * What the page needs back from a frame (CSS pixels): where the floor is on the screen (floor x, z to the screen, a
 * homography row by row); and, going on, where the last screen is (its layout at rest to the screen now) and the
 * oculus's outline (a CSS clip path; null once the camera is through).
 */
export type HallOut = { floor: number[]; end: number[] | null; clip: string | null };
const PV = new THREE.Matrix4();
/** the picture of the level plane at height y that a camera takes: (x, z) to CSS pixels on a w x h screen */
function planeH(cam: THREE.PerspectiveCamera, y: number, w: number, h: number) {
  cam.updateMatrixWorld();
  PV.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
  const e = PV.elements, row = (i: number) => [e[i], e[8 + i], e[4 + i] * y + e[12 + i]];
  const X = row(0), Y = row(1), W = row(3);
  return [
    ((X[0] + W[0]) * w) / 2, ((X[1] + W[1]) * w) / 2, ((X[2] + W[2]) * w) / 2,
    ((W[0] - Y[0]) * h) / 2, ((W[1] - Y[1]) * h) / 2, ((W[2] - Y[2]) * h) / 2,
    W[0], W[1], W[2],
  ];
}
function inv3(m: number[]) {
  const [a, b, c, d, e, f, g, h, i] = m;
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g, det = a * A + b * B + c * C || 1e-12;
  return [A / det, -(b * i - c * h) / det, (b * f - c * e) / det, B / det, (a * i - c * g) / det, -(a * f - c * d) / det,
    C / det, -(a * h - b * g) / det, (a * e - b * d) / det];
}
function mul3(a: number[], b: number[]) {
  const o = new Array<number>(9);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) o[i * 3 + j] = a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j];
  return o;
}

export function createHall(canvas: HTMLCanvasElement, small: boolean) {
  // alpha: the sky through the oculus can open onto the page behind the canvas
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  const bg = U.uBg.value;
  renderer.setClearColor(new THREE.Color().setRGB(bg.x, bg.y, bg.z, THREE.LinearSRGBColorSpace), 1);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(48, 16 / 9, 0.2, 1600);
  camera.rotation.order = "YXZ";
  // where the camera ends, looking straight up at the last screen (to know where that screen lies on its sheet)
  const endCam = new THREE.PerspectiveCamera(48, 16 / 9, 0.2, 1600);
  endCam.rotation.order = "YXZ";

  const mat = engraveMaterial(), inkLine = lineMaterial("ink", 0.62), orangeLine = lineMaterial("orange", 0.9);
  const { shell, cast, rot } = buildHall();
  const shellMesh = new THREE.Mesh(shell, mat); shellMesh.receiveShadow = true;
  const castMesh = new THREE.Mesh(cast, mat); castMesh.castShadow = castMesh.receiveShadow = true;
  const rotMesh = new THREE.Mesh(rot, mat); rotMesh.castShadow = rotMesh.receiveShadow = true;
  const edges = new THREE.LineSegments(mergeGeometries([shell, cast, rot].map((g) => new THREE.EdgesGeometry(g, 24))), inkLine);
  scene.add(shellMesh, castMesh, rotMesh, edges);

  // light: a low sun from the front right, a shaft through the oculus, a little bounce under the dome
  const L = v3(0.5, 0.7, 0.5).normalize();
  const sun = new THREE.DirectionalLight(0xffffff, Math.PI * 1.0);
  sun.target.position.set(0, 0, -24); sun.position.copy(sun.target.position).addScaledVector(L, 80);
  sun.castShadow = true; sun.shadow.mapSize.set(small ? 1024 : 2048, small ? 1024 : 2048);
  Object.assign(sun.shadow.camera, { left: -50, right: 50, top: 50, bottom: -50, near: 1, far: 180 });
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.05; sun.shadow.radius = 2;
  // under the dome the sun gets in only through the oculus; a shaft from above and a key light pick out the arm
  const spot = new THREE.SpotLight(0xffffff, Math.PI * 1.1, 0, 0.19, 0.6, 0);
  spot.position.set(0, DRUM_H + ROT_R + 2, ROT_Z); spot.target.position.set(0, 0, ROT_Z);
  const key = new THREE.SpotLight(0xffffff, Math.PI * 1.15, 0, 0.3, 0.7, 0);
  key.position.set(5.2, 6.5, ROT_Z + 7.5); key.target.position.set(0, 2.9, ROT_Z);
  const bounce = new THREE.PointLight(0xffffff, 1.25, 26, 0); bounce.position.set(0, 2.6, ROT_Z);
  scene.add(sun, sun.target, spot, spot.target, key, key.target, bounce, new THREE.AmbientLight(0xffffff, 0.42));

  // the arm on its plinth
  const arm = buildArm(mat, inkLine, orangeLine);
  arm.root.position.set(0, 1.3, ROT_Z); arm.root.scale.setScalar(1.5);
  scene.add(arm.root);
  setPose(arm, REST);

  // the shaft of light, dust in it, and the sky through the oculus
  const topY = DRUM_H + ROT_R * Math.cos(DOME_PHI0);
  const shaftMat = shaftMaterial();
  const shaftMesh = new THREE.Mesh(new THREE.CylinderGeometry(OCULUS * 0.98, 3.1, topY - 1.3, 96, 1, true), shaftMat);
  shaftMesh.position.set(0, 1.3 + (topY - 1.3) / 2, ROT_Z);
  const dustN = small ? 260 : 520, dp = new Float32Array(dustN * 3), ds = new Float32Array(dustN);
  for (let i = 0; i < dustN; i++) {
    const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * 2.5;
    dp.set([Math.cos(a) * r, Math.random() * 19, Math.sin(a) * r], i * 3); ds[i] = Math.random();
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute("position", new THREE.BufferAttribute(dp, 3));
  dustGeo.setAttribute("aSeed", new THREE.BufferAttribute(ds, 1));
  const dustMat = dustMaterial();
  const dust = new THREE.Points(dustGeo, dustMat); dust.position.set(0, 0, ROT_Z); dust.frustumCulled = false;
  const skyMat = skyMaterial();
  const sky = new THREE.Mesh(new THREE.CircleGeometry(6, 64), skyMat);
  sky.rotation.x = Math.PI / 2; sky.position.set(0, topY + 2.6, ROT_Z);
  scene.add(shaftMesh, dust, sky);

  // the plates' drawings
  const loader = new THREE.TextureLoader();
  const plateMats = PLATES.map((pl) => {
    const tex = (f: string) => {
      const t = loader.load(asset(`/v8/s5-work-p${pl.i}${f}${small ? "-sm" : ""}.webp`), (t) => {
        const img = t.image as HTMLImageElement, a = img.width / img.height, s = 2.32;
        mesh.scale.set(a >= 1 ? s : s * a, a >= 1 ? s / a : s, 1);
      });
      t.anisotropy = 4; t.colorSpace = THREE.NoColorSpace;
      return t;
    };
    const m = drawingMaterial(tex("-ink"), tex(""));
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), m);
    const q = new THREE.Quaternion().setFromAxisAngle(v3(0, 1, 0), pl.ry);
    mesh.position.copy(v3(0, PLATE_Y, 0.025).applyQuaternion(q).add(v3(pl.x, 0, pl.z)));
    mesh.quaternion.copy(q); mesh.scale.set(2.32, 2.32, 1);
    scene.add(mesh);
    return m;
  });

  let shadowsDrawn = false, w = 1, h = 1, dpr = 1;
  const look = { x: 0, y: 0 };

  return {
    resize(width: number, height: number, ratio: number) {
      w = width; h = height; dpr = ratio;
      renderer.setPixelRatio(ratio); renderer.setSize(width, height, false);
      camera.aspect = endCam.aspect = width / height; camera.updateProjectionMatrix();
      U.uPx.value = 6.5 * ratio;
    },
    render({ p, time, px, py, come, top, go }: HallFrame): HallOut {
      U.uTime.value = time;
      U.uExposure.value = 0.78;
      // the engraving is all there: the camera finds it. The floor stands in for the page's sheet while the plate lies
      // on it, then takes on its own engraving as the camera comes down
      U.uReveal.value = 1;
      U.uSheet.value = 1 - sm(0.42, 0.86, come);
      U.uFloorHatch.value = sm(0.6, 1, come);

      // camera: its path through the hall
      const portrait = w < h;
      const pos = v3(along(p, (i) => KEYS[i].pos[0]), along(p, (i) => KEYS[i].pos[1]), along(p, (i) => KEYS[i].pos[2]));
      let yaw = along(p, (i) => ANG[i].yaw);
      let pitch = along(p, (i) => ANG[i].pitch);
      const fov = along(p, (i) => KEYS[i].fov);
      if (portrait) {
        // on a tall screen, keep the plates nearer the middle; in the rotunda, aim at the arm itself (on a wide screen
        // it sits right of centre to leave room for the text)
        const r = sm(0.6, 0.68, p);
        pos.x *= 0.6 + 0.25 * r;
        yaw = yaw * 1.12 * (1 - r) + Math.atan2(pos.x, pos.z - ROT_Z) * r;
      }
      const vfov = portrait ? 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(fov) / 2) * Math.min(1.75, (h / w) * 0.9)) : THREE.MathUtils.degToRad(fov);
      if (top) {
        U.uGridA.value.set(top.grid[0], top.grid[1], top.grid[2], top.grid[3]);
        U.uGridOff.value.set(top.off[0], top.off[1]);
      }
      // coming in: from straight down over the plate on the forecourt, the camera tips up first, then comes down and on
      // to the temple front, the plate sliding away under it and the temple rising ahead
      if (come < 1 && top) {
        const kp = glide(sm(0, 0.74, come)), ky = glide(sm(0.04, 1, come)), kz = glide(sm(0, 0.94, come)), kx = glide(sm(0, 0.8, come));
        const y1 = pos.y;
        // it tracks a little to one side on the way down, still facing the temple, so the temple turns as it rises
        const side = 3.4 * hump(come);
        pos.set(top.x0 + (pos.x - top.x0) * kx + side, Math.exp(Math.log(top.h0) + (Math.log(y1) - Math.log(top.h0)) * ky), top.z0 + (pos.z - top.z0) * kz);
        pitch = -Math.PI / 2 + (pitch + Math.PI / 2) * kp;
        yaw = (yaw + Math.atan2(side, Math.max(6, pos.z - 10))) * kp;
      }
      // going on: up the shaft of light, turning slowly, and through the oculus, until it looks straight up
      const endYaw = yaw + 0.9;
      if (go > 0) {
        const k = glide(go), kxz = glide(sm(0, 0.7, go));
        pos.set(pos.x * (1 - kxz), pos.y + (END_Y - pos.y) * k, pos.z + (ROT_Z - pos.z) * kxz);
        pitch += (Math.PI / 2 - 1e-4 - pitch) * glide(sm(0, 0.75, go));
        yaw += 0.9 * k;
      }
      const still = Math.min(1, come * come) * (1 - go);
      look.x += (px - look.x) * 0.06; look.y += (py - look.y) * 0.06;
      camera.position.copy(pos);
      camera.rotation.set(pitch - look.y * 0.03 * still, yaw - look.x * 0.045 * still, 0);
      camera.fov = THREE.MathUtils.radToDeg(vfov); camera.updateProjectionMatrix();
      renderer.setClearAlpha(go > 0 ? 0 : 1);

      // the plates: a plate's orange comes in as it faces you
      PLATES.forEach((pl, i) => { plateMats[i].uniforms.uMix.value = sm(T.frameHalf * 1.4, 0, Math.abs(p - pl.p)); });

      // the arm wakes, turns to you, then reaches for the oculus
      const a = sm(T.arm[0], T.arm[1], p), b = sm(T.arm[1] + 0.02, T.dome[0] + 0.03, p);
      const pose = mixPose(mixPose(REST, REACH, a), UP, b);
      pose[1] += Math.sin(time * 0.6) * 0.012 * (1 - b * 0.6); pose[3] += Math.sin(time * 0.9 + 1) * 0.02;
      setPose(arm, pose);
      if (!shadowsDrawn) { shadowsDrawn = true; renderer.shadowMap.needsUpdate = true; }

      const ring = sm(T.dome[0] - 0.02, 0.985, p);
      skyMat.uniforms.uRing.value = ring;
      skyMat.uniforms.uWindow.value = sm(0.04, 0.42, go);
      shaftMat.uniforms.uA.value = (0.55 + 0.45 * sm(0.55, 0.75, p)) * (1 - sm(0.2, 0.7, go));
      dustMat.uniforms.uSize.value = 2.6 * dpr;

      renderer.render(scene, camera);

      // back to the page, in CSS pixels: the floor; going on, the last screen on its sheet above, and the oculus
      const floor = planeH(camera, 0, w, h);
      let end: number[] | null = null, clip: string | null = null;
      if (go > 0) {
        endCam.position.set(0, END_Y, ROT_Z);
        endCam.rotation.set(Math.PI / 2 - 1e-4, endYaw, 0);
        endCam.fov = camera.fov; endCam.updateProjectionMatrix();
        end = mul3(planeH(camera, SKY_Y, w, h), inv3(planeH(endCam, SKY_Y, w, h)));
        if (pos.y < TOP_Y - 0.05) {
          const R = planeH(camera, TOP_Y, w, h), pts: string[] = [];
          let behind = false;
          for (let i = 0; i < 48; i++) {
            const a = (i / 48) * Math.PI * 2, x = OCULUS * 0.985 * Math.cos(a), z = ROT_Z + OCULUS * 0.985 * Math.sin(a);
            const W = R[6] * x + R[7] * z + R[8];
            if (W <= 1e-4) { behind = true; break; }
            pts.push(`${((R[0] * x + R[1] * z + R[2]) / W).toFixed(1)}px ${((R[3] * x + R[4] * z + R[5]) / W).toFixed(1)}px`);
          }
          clip = behind ? "polygon(0 0, 0 0, 0 0)" : `polygon(${pts.join(", ")})`;
        }
      }
      return { floor, end, clip };
    },
    dispose() {
      renderer.dispose();
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose();
        const mm = m.material as THREE.Material | THREE.Material[] | undefined;
        (Array.isArray(mm) ? mm : mm ? [mm] : []).forEach((x) => x.dispose());
      });
    },
  };
}

export type Hall = ReturnType<typeof createHall>;
