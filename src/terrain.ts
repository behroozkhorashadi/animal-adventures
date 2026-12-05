// Terrain height function, zone lookup and simple collision world.
import { WORLD, ZoneId, ANTARCTICA, VILLAGE, VALLEY, JUNGLE, JUNGLE_FEATURES, DESERT, BAMBOO, PASS_HALF, HALFWAY } from './config';

// ---- deterministic value noise -------------------------------------------------
function hash(x: number, z: number): number {
  let h = (x * 374761393 + z * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
function smooth(t: number) { return t * t * (3 - 2 * t); }
export function noise2(x: number, z: number): number {
  const xi = Math.floor(x), zi = Math.floor(z);
  const xf = x - xi, zf = z - zi;
  const a = hash(xi, zi), b = hash(xi + 1, zi), c = hash(xi, zi + 1), d = hash(xi + 1, zi + 1);
  const u = smooth(xf), v = smooth(zf);
  return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
}
export function fbm(x: number, z: number, oct = 4): number {
  let s = 0, a = 0.5, f = 1, n = 0;
  for (let i = 0; i < oct; i++) { s += a * noise2(x * f, z * f); n += a; a *= 0.5; f *= 2.03; }
  return s / n; // 0..1
}

export function smoothstep(e0: number, e1: number, x: number) {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

// Seeded RNG for layout
export function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---- layout features ------------------------------------------------------------
export const PITS = [
  { x: 155, z: -28, r: 11, zone: 'savanna' as ZoneId },
  { x: -158, z: 30, r: 10, zone: 'swamp' as ZoneId },
  { x: -40, z: 292, r: 10, zone: 'antarctica' as ZoneId },
];
export const WATER_LEVEL = 0;

/** The snowy mountain behind your home: a round hill you can walk all the way up, with a flat top. */
export const MOUNTAIN = { x: 0, z: -50, r: 26, top: 5, h: 22 };

function forestH(x: number, z: number): number {
  let h = (fbm(x * 0.025 + 10, z * 0.025) - 0.5) * 7 + (fbm(x * 0.09, z * 0.09) - 0.5) * 1.2;
  // flatten starting clearing
  const dc = Math.hypot(x - 0, z - 0);
  h *= smoothstep(10, 24, dc);
  // gentle bowl for the hidden clearing
  const dh = Math.hypot(x + 50, z - 45);
  h = h * smoothstep(5, 12, dh) + 0.6 * (1 - smoothstep(5, 12, dh));
  const dm = Math.hypot(x - MOUNTAIN.x, z - MOUNTAIN.z);
  if (dm < MOUNTAIN.r) { const w = 1 - smoothstep(MOUNTAIN.top, MOUNTAIN.r, dm); h = h * (1 - w) + MOUNTAIN.h * w; }
  return h + 0.2;
}

function savannaH(x: number, z: number): number {
  let h = (fbm(x * 0.018 + 40, z * 0.018 + 7) - 0.5) * 5 + (fbm(x * 0.07, z * 0.07) - 0.5) * 0.6;
  return h + 0.6;
}

function swampH(x: number, z: number): number {
  // mostly just above / below the water line with muddy islands
  const n = fbm(x * 0.04 - 30, z * 0.04 + 12);
  let h = (n - 0.52) * 2.4;
  const islands = fbm(x * 0.09 + 5, z * 0.09 - 3);
  if (islands > 0.58) h += (islands - 0.58) * 4;
  return h;
}

const FLAT_SPOTS: { x: number; z: number; r: number; h?: number }[] = [
  { x: 37, z: 37, r: 11 }, { x: -28, z: 8, r: 7 }, { x: -22, z: -34, r: 10 }, { x: 22, z: -22, r: 7 },
  { x: -50, z: 45, r: 11 },
  { x: 167, z: 35, r: 14 }, { x: 118, z: -34, r: 8 },
  { x: 205, z: -60, r: 22 },   // the Ancient Pyramid
  { x: 35, z: -60, r: 10, h: -1.2 }, // the Frog Pond
  { x: 24, z: -8, r: 14 },          // the house next door
];
function rawAt(x: number, z: number) {
  const E = WORLD.zoneEdge;
  return x > E ? savannaH(x, z) : x < -E ? swampH(x, z) : forestH(x, z);
}

function baseHeight(x: number, z: number): number {
  const E = WORLD.zoneEdge;
  let h: number;
  if (x > E - 8) {
    const w = smoothstep(E - 8, E + 8, x);
    h = forestH(x, z) * (1 - w) + savannaH(x, z) * w;
  } else if (x < -E + 8) {
    const w = smoothstep(-E + 8, -E - 8, x);
    h = forestH(x, z) * (1 - w) + swampH(x, z) * w;
  } else h = forestH(x, z);

  // gate corridors: flat, safe crossing
  for (const gx of [E, -E]) {
    const d = Math.abs(x - gx);
    if (d < 16 && Math.abs(z) < 12) {
      const w = (1 - smoothstep(6, 16, d)) * (1 - smoothstep(6, 12, Math.abs(z)));
      h = h * (1 - w) + 0.35 * w;
    }
  }
  // flat pads under landmarks so their rocks/platforms sit nicely
  for (const s of FLAT_SPOTS) {
    const d = Math.hypot(x - s.x, z - s.z);
    if (d < s.r) {
      if (s.h === undefined) s.h = rawAt(s.x, s.z);
      const w = 1 - smoothstep(s.r * 0.55, s.r, d);
      h = h * (1 - w) + s.h * w;
    }
  }
  // raise terrain near the outer border so the world feels enclosed
  // north of the forest: the big hill, then the village farmland
  const E2 = WORLD.zoneEdge;
  const inCol = Math.abs(x) < E2 + 7;
  if (inCol && z > 50) {
    const w = smoothstep(62, 80, z);
    h = h * (1 - w) + villageH(x, z) * w;
    h += 6.5 * Math.exp(-(((z - VILLAGE.ridgeZ) / 6.5) ** 2)); // the hill you climb over
  }
  // south of the forest: another hill, then Wonder Valley
  if (inCol && z < -128) {
    const w = smoothstep(-138, -156, z);
    h = h * (1 - w) + valleyH(x, z) * w;
    h += 6.5 * Math.exp(-(((z - VALLEY.ridgeZ) / 6.5) ** 2));
  }
  // over the far hills: a pass over a hill, then the Sunny Desert (east) or the Bamboo Garden (west)
  const far = Math.abs(x) > WORLD.maxX - 14 && !inCol;
  if (far) {
    const east = x > 0, L = east ? DESERT : BAMBOO, rx = east ? WORLD.maxX + 4 : WORLD.minX - 4;
    const w = east ? smoothstep(WORLD.maxX - 6, WORLD.maxX + 10, x) : smoothstep(WORLD.minX + 6, WORLD.minX - 10, x);
    h = h * (1 - w) + (east ? desertH(x, z) : bambooH(x, z)) * w;
    const inPass = 1 - smoothstep(PASS_HALF - 2, PASS_HALF + 6, Math.abs(z - L.passZ));
    h += 5.5 * Math.exp(-(((x - rx) / 6) ** 2)) * inPass; // the hill you walk over
  }
  let bx = Math.min(x - WORLD.minX, WORLD.maxX - x);
  if (far) {
    const east = x > 0, L = east ? DESERT : BAMBOO;
    const open = (1 - smoothstep(PASS_HALF - 1, PASS_HALF + 5, Math.abs(z - L.passZ))) * 20; // the gap in the hills
    const sb = (east ? WORLD.maxX - x : x - WORLD.minX) + open; // the near side (savanna or swamp)
    const lb = Math.min((east ? x - L.minX : L.maxX - x) + open, east ? L.maxX - x : x - L.minX, z - L.minZ, L.maxZ - z); // the far land's own edges
    bx = Math.max(sb, lb);
  }
  const bz = (far && Math.abs(x) > WORLD.maxX) ? 99 : Math.min(z - (inCol ? VALLEY.minZ : WORLD.minZ), inCol ? 99 : WORLD.maxZ - z);
  if (inCol && z > VILLAGE.maxZ - 4) h -= smoothstep(VILLAGE.maxZ - 2, VILLAGE.maxZ + 9, z) * 9; // the village's north shore drops into the sea
  if (inCol && z > 70) bx = Math.min(bx, E2 - Math.abs(x) + 2 + (1 - smoothstep(70, 82, z)) * 20); // hills along the village sides
  if (inCol && z < -152) bx = Math.min(bx, E2 - Math.abs(x) + 2 + (1 - smoothstep(-152, -164, z)) * 20); // and along the valley sides
  const b = Math.min(bx, bz);
  if (b < 10) h += (10 - b) * (10 - b) * 0.07;
  return h;
}

// ---- Wonder Valley: a soft flowery meadow with flat pads for the places to explore ----
export const VALLEY_PADS = [
  { x: 0, z: -162, r: 7 }, { x: -34, z: -188, r: 20 }, { x: 32, z: -182, r: 10 }, { x: 36, z: -226, r: 16 },
  { x: -36, z: -228, r: 10 }, { x: 0, z: -205, r: 10 }, { x: -6, z: -240, r: 7 }, { x: 20, z: -165, r: 7 }, { x: -48, z: -161, r: 7 },
];
function valleyH(x: number, z: number): number {
  let h = 0.7 + (fbm(x * 0.035 + 31, z * 0.035 - 50) - 0.5) * 2.4;
  for (const s of VALLEY_PADS) {
    const d = Math.hypot(x - s.x, z - s.z);
    if (d < s.r) { const w = 1 - smoothstep(s.r * 0.6, s.r, d); h = h * (1 - w) + 0.7 * w; }
  }
  return h;
}

// ---- the Sunny Desert: rolling sand dunes, an oasis, a mesa ----------------------
export const DESERT_SPOTS = {
  oasis: { x: 300, z: 0, r: 13 },
  mesa: { x: 318, z: 45, r: 11, h: 7.5 },
  arch: { x: 280, z: -30 },
  pyramids: { x: 330, z: -28 },
  dune: { x: 270, z: 50 },
};
function desertH(x: number, z: number): number {
  let h = 0.8 + Math.sin(x * 0.11 + Math.sin(z * 0.05) * 2) * 0.9 + (fbm(x * 0.03 + 5, z * 0.03 + 77) - 0.5) * 2.4;
  const S = DESERT_SPOTS;
  // a big dune to climb and slide down
  const dd = Math.hypot((x - S.dune.x) * 0.8, z - S.dune.z);
  h += 6 * Math.exp(-((dd / 9) ** 2));
  // flat sand around the entry and the places
  for (const f of [{ x: 256, z: 9, r: 10 }, { x: S.arch.x, z: S.arch.z, r: 10 }, { x: S.pyramids.x, z: S.pyramids.z, r: 14 }]) {
    const d = Math.hypot(x - f.x, z - f.z);
    if (d < f.r) { const w = 1 - smoothstep(f.r * 0.5, f.r, d); h = h * (1 - w) + 0.8 * w; }
  }
  // the oasis pond
  const dl = Math.hypot(x - S.oasis.x, z - S.oasis.z);
  if (dl < S.oasis.r + 6) { const w = 1 - smoothstep(S.oasis.r - 4, S.oasis.r + 6, dl); h = h * (1 - w) + (dl < S.oasis.r - 3 ? -1.4 : 0.5) * w; }
  // the mesa: a tall flat-topped rock (climb the steps!)
  const dm = Math.hypot(x - S.mesa.x, z - S.mesa.z);
  if (dm < S.mesa.r + 1.5) { const w = 1 - smoothstep(S.mesa.r - 0.5, S.mesa.r + 1.5, dm); h = h * (1 - w) + S.mesa.h * w; }
  return h;
}

// ---- the Bamboo Garden: soft green hills, a koi pond, cherry trees -----------------
export const BAMBOO_SPOTS = {
  pond: { x: -295, z: -15, r: 12 },
  teahouse: { x: -320, z: 30, r: 9 },
  pandas: { x: -275, z: 28, r: 10 },
  hill: { x: -322, z: -48, r: 12, h: 6 },
};
function bambooH(x: number, z: number): number {
  let h = Math.max(0.4, 1.0 + (fbm(x * 0.035 - 60, z * 0.035 + 15) - 0.5) * 3.2);
  const S = BAMBOO_SPOTS;
  for (const f of [{ x: -256, z: -9, r: 10 }, S.teahouse, S.pandas]) {
    const d = Math.hypot(x - f.x, z - f.z);
    if (d < f.r) { const w = 1 - smoothstep(f.r * 0.5, f.r, d); h = h * (1 - w) + 1.0 * w; }
  }
  const dl = Math.hypot(x - S.pond.x, z - S.pond.z);
  if (dl < S.pond.r + 5) { const w = 1 - smoothstep(S.pond.r - 3, S.pond.r + 5, dl); h = h * (1 - w) + (dl < S.pond.r - 2 ? -1.3 : 0.6) * w; }
  // a round lookout hill with a little shrine on top
  const dh = Math.hypot(x - S.hill.x, z - S.hill.z);
  if (dh < S.hill.r) { const w = 1 - smoothstep(3, S.hill.r, dh); h = h * (1 - w) + S.hill.h * w; }
  return h;
}

// ---- Human Village: gentle farmland with flat pads for buildings ----------
const VILLAGE_FLAT = [
  { x: 0, z: 100, r: 16 }, { x: -28, z: 128, r: 12 }, { x: 28, z: 135, r: 13 }, { x: -8, z: 145, r: 9 },
  { x: 8, z: 125, r: 5 },
  { x: 16, z: 84, r: 8 }, { x: -18, z: 82, r: 8 }, { x: 52, z: 128, r: 8 }, { x: -52, z: 132, r: 8 }, { x: -10, z: 130, r: 7 },
];
function villageH(x: number, z: number): number {
  let h = 0.6 + (fbm(x * 0.03 + 11, z * 0.03 + 90) - 0.5) * 1.8;
  for (const s of VILLAGE_FLAT) {
    const d = Math.hypot(x - s.x, z - s.z);
    if (d < s.r) { const w = 1 - smoothstep(s.r * 0.55, s.r, d); h = h * (1 - w) + 0.6 * w; }
  }
  return h;
}

// ---- Antarctica: snowy island with ice cliffs dropping into the sea ----------
const ANT_FLAT = [
  { x: 0, z: 266, r: 16, h: 0.8 }, { x: -40, z: 292, r: 17, h: 0.8 }, { x: 35, z: 282, r: 10, h: 0.9 },
  { x: -30, z: 340, r: 14, h: 0.7 }, { x: 20, z: 340, r: 9, h: 1.0 }, { x: 48, z: 362, r: 11, h: 1.0 },
];
/** The Fish Lagoon in Antarctica: icy water where penguins can swim and catch fish. */
export const FISH_LAGOON = { x: 55, z: 315, r: 11 };
function antarcticaH(x: number, z: number): number {
  const A = ANTARCTICA;
  let h = 1.2 + (fbm(x * 0.03 + 70, z * 0.03 - 20) - 0.5) * 6 + (fbm(x * 0.12, z * 0.12) - 0.5) * 0.5;
  h = Math.max(h, 0.35);
  for (const s of ANT_FLAT) {
    const d = Math.hypot(x - s.x, z - s.z);
    if (d < s.r) { const w = 1 - smoothstep(s.r * 0.5, s.r, d); h = h * (1 - w) + s.h * w; }
  }
  { const d = Math.hypot(x - FISH_LAGOON.x, z - FISH_LAGOON.z); if (d < FISH_LAGOON.r) { const w = 1 - smoothstep(FISH_LAGOON.r - 3, FISH_LAGOON.r, d); h = h * (1 - w) - 1.5 * w; } }
  const out = Math.max(A.minX - x, x - A.maxX, A.minZ - z, z - A.maxZ);
  if (out > -3) h -= smoothstep(-3, 6, out) * 18; // ice cliffs into the ocean
  return h;
}

/** Jungle Island: rolling jungle hills, a sandy beach in the south, a cliff with a waterfall and its pool. */
function jungleH(x: number, z: number): number {
  const A = JUNGLE, F = JUNGLE_FEATURES;
  let h = 1.3 + (fbm(x * 0.03 + 11, z * 0.03 - 7) - 0.5) * 4.5 + (fbm(x * 0.1, z * 0.1 + 3) - 0.5) * 0.4;
  h = Math.max(h, 0.6);
  // the beach: gently sloping sand down to the sea
  const beach = 0.15 + Math.max(0, z - A.minZ) * 0.025;
  const wb = 1 - smoothstep(624, 646, z);
  h = h * (1 - wb) + beach * wb;
  // the waterfall cliff and its pool
  const dp = Math.hypot(x - F.plateau.x, z - F.plateau.z);
  if (dp < F.plateau.r + 3) { const w = 1 - smoothstep(F.plateau.r - 1, F.plateau.r + 3, dp); h = h * (1 - w) + F.plateau.h * w; }
  const dl = Math.hypot(x - F.pool.x, z - F.pool.z);
  if (dl < F.pool.r + 2) { const w = 1 - smoothstep(F.pool.r - 2, F.pool.r + 2, dl); h = h * (1 - w) - 1.3 * w; }
  // the edges drop into the sea
  const out = Math.max(A.minX - x, x - A.maxX, -1e9, z - A.maxZ);
  if (out > -4) h -= smoothstep(-4, 6, out) * 14;
  if (z < A.minZ + 2) h -= (A.minZ + 2 - z) * 0.08;
  return h;
}

/** Height of the terrain surface (ignores rocks/platforms). */
export function terrainHeight(x: number, z: number): number {
  if (z < -300) return 0; // inside your house (a flat floor)
  let h = z > 500 ? jungleH(x, z) : z > 200 ? antarcticaH(x, z) : baseHeight(x, z);
  if (z > 140 && z < 800) {
    // the halfway island on the Long Sea Bridge (a rounded square of sand)
    const I = HALFWAY, q = Math.max(Math.abs(x - I.x), Math.abs(z - I.z)) * 0.7 + Math.hypot(x - I.x, z - I.z) * 0.3;
    if (q < I.r + 8) { const w = 1 - smoothstep(I.r - 1, I.r + 5, q); h = Math.max(h, h * (1 - w) + 0.8 * w); }
  }
  for (const p of PITS) {
    const d = Math.hypot(x - p.x, z - p.z);
    if (d < p.r + 1) h = h * smoothstep(p.r - 2.2, p.r + 0.5, d) + -30 * (1 - smoothstep(p.r - 2.2, p.r + 0.5, d));
  }
  return h;
}

export function zoneAt(x: number, z = 0): ZoneId {
  if (z < -300) return x >= 100 ? 'village' : 'forest'; // rooms: the barn and human houses belong to the village
  if (z > 500) return 'jungle';
  if (z > 200) return 'antarctica';
  if (z > VILLAGE.ridgeZ + 2 && Math.abs(x) < WORLD.zoneEdge) return 'village';
  if (x > WORLD.zoneEdge) return 'savanna';
  if (x < -WORLD.zoneEdge) return 'swamp';
  return 'forest';
}

export function inPit(x: number, z: number, margin = 0): boolean {
  return PITS.some((p) => Math.hypot(x - p.x, z - p.z) < p.r + margin);
}

/** Muddy/shallow swamp water (slows most animals). */
export function isMud(x: number, z: number): boolean {
  return x > WORLD.minX && zoneAt(x, z) === 'swamp' && terrainHeight(x, z) < WATER_LEVEL - 0.05;
}

// ---- colliders -------------------------------------------------------------------
// Cylinders and boxes. `top` is the walkable top surface height (use a big value
// for things you cannot stand on, like tree trunks).
// `bottom` (optional) makes a collider float: things below it can walk underneath (upstairs floors, upstairs furniture).
export interface CylCollider { kind: 'cyl'; x: number; z: number; r: number; top: number; tall?: boolean; bottom?: number }
export interface BoxCollider { kind: 'box'; minX: number; maxX: number; minZ: number; maxZ: number; top: number; tall?: boolean; bottom?: number }
export type Collider = CylCollider | BoxCollider;

export class CollisionWorld {
  colliders: Collider[] = [];
  // coarse grid for fast lookup
  private grid = new Map<string, Collider[]>();
  private cell = 8;

  add(c: Collider) {
    this.colliders.push(c);
    const [x0, x1, z0, z1] = c.kind === 'cyl' ? [c.x - c.r, c.x + c.r, c.z - c.r, c.z + c.r] : [c.minX, c.maxX, c.minZ, c.maxZ];
    for (let gx = Math.floor(x0 / this.cell); gx <= Math.floor(x1 / this.cell); gx++)
      for (let gz = Math.floor(z0 / this.cell); gz <= Math.floor(z1 / this.cell); gz++) {
        const k = gx + ',' + gz;
        let a = this.grid.get(k);
        if (!a) this.grid.set(k, (a = []));
        a.push(c);
      }
    return c;
  }
  remove(c: Collider) {
    this.colliders = this.colliders.filter((o) => o !== c);
    for (const [k, a] of this.grid) this.grid.set(k, a.filter((o) => o !== c));
  }
  near(x: number, z: number): Collider[] {
    const out: Collider[] = [];
    const gx = Math.floor(x / this.cell), gz = Math.floor(z / this.cell);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const a = this.grid.get(gx + i + ',' + (gz + j));
      if (a) for (const c of a) if (!out.includes(c)) out.push(c);
    }
    return out;
  }

  /** Highest surface under (x,z) that an object whose feet are at `y` can stand on. */
  groundAt(x: number, z: number, y: number, stepUp: number, radius = 0): number {
    let g = terrainHeight(x, z);
    for (const c of this.near(x, z)) {
      if (c.top > y + stepUp) continue;
      if (contains(c, x, z, -radius * 0.5)) g = Math.max(g, c.top);
    }
    return g;
  }

  /** Push a circle at (x,z) out of any collider taller than the feet height. */
  resolve(pos: { x: number; z: number }, y: number, radius: number, stepUp: number) {
    for (const c of this.near(pos.x, pos.z)) {
      if (c.top <= y + stepUp) continue;
      if (c.bottom !== undefined && y + 1.0 < c.bottom) continue; // you're underneath it
      if (c.kind === 'cyl') {
        const dx = pos.x - c.x, dz = pos.z - c.z;
        const d = Math.hypot(dx, dz), min = c.r + radius;
        if (d < min) {
          if (d < 1e-4) { pos.x += min; continue; }
          pos.x = c.x + (dx / d) * min;
          pos.z = c.z + (dz / d) * min;
        }
      } else {
        const cx = Math.max(c.minX, Math.min(pos.x, c.maxX));
        const cz = Math.max(c.minZ, Math.min(pos.z, c.maxZ));
        const dx = pos.x - cx, dz = pos.z - cz;
        const d = Math.hypot(dx, dz);
        if (d < radius) {
          if (d < 1e-4) {
            // inside the box: push out the shortest way
            const opts = [
              [c.minX - radius - pos.x, 0], [c.maxX + radius - pos.x, 0],
              [0, c.minZ - radius - pos.z], [0, c.maxZ + radius - pos.z],
            ];
            opts.sort((a, b) => Math.abs(a[0] + a[1]) - Math.abs(b[0] + b[1]));
            pos.x += opts[0][0]; pos.z += opts[0][1];
          } else {
            pos.x = cx + (dx / d) * radius;
            pos.z = cz + (dz / d) * radius;
          }
        }
      }
    }
  }

  /** Is a point inside something solid (used for coin placement & camera). */
  blocked(x: number, z: number, y: number, pad = 0): boolean {
    for (const c of this.near(x, z)) if (c.top > y && (c.bottom === undefined || y >= c.bottom) && contains(c, x, z, -pad)) return true;
    return false;
  }
}

function contains(c: Collider, x: number, z: number, shrink: number): boolean {
  if (c.kind === 'cyl') return Math.hypot(x - c.x, z - c.z) < c.r - shrink;
  return x > c.minX + shrink && x < c.maxX - shrink && z > c.minZ + shrink && z < c.maxZ - shrink;
}
