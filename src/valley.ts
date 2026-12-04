// Wonder Valley: a flowery valley over the southern hill, full of places to explore,
// plus the Explorer's Treasure Hunt (12 glowing treasures, some here and some around the world).
import * as THREE from 'three';
import { VALLEY } from './config';
import { terrainHeight, fbm, noise2, rng, smoothstep, CollisionWorld, MOUNTAIN } from './terrain';
import { groundDetailTexture, signTexture } from './textures';

const std = (color: number, rough = 0.85, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) => new THREE.MeshStandardMaterial({ color, roughness: rough, ...extra });
const glow = (color: number, i = 0.6) => new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: i, roughness: 0.4 });

function mesh(parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number) {
  const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; parent.add(m); return m;
}

// ---- where things are ---------------------------------------------------------
export const MAZE = { x: -34, z: -188 };
export const MUSHROOMS = { x: 32, z: -182 };
export const TOWER = { x: 42, z: -226 };
export const FOSSIL = { x: -36, z: -228 };
export const STONES = { x: 0, z: -205 };
export const TURTLE = { x: -6, z: -240 };
export const FAIRIES = { x: 20, z: -165 };
export const CRYSTALS = { x: -48, z: -161 };

const gy = (x: number, z: number) => terrainHeight(x, z);
const MUSH_STEPS = 5, MUSH_RISE = 1.0;
const TOWER_H = 7.2;

export interface Treasure { id: string; name: string; emoji: string; hint: string; x: number; z: number; y: () => number; color: number }

/** The 12 treasures of the Explorer's Treasure Hunt. */
export const TREASURES: Treasure[] = [
  { id: 'crown', name: 'Golden Crown', emoji: '👑', hint: 'In the very middle of the hedge maze in Wonder Valley.', x: MAZE.x, z: MAZE.z, y: () => gy(MAZE.x, MAZE.z) + 1.1, color: 0xffd34a },
  { id: 'star', name: 'Fairy Star', emoji: '⭐', hint: 'On top of the giant glowing mushrooms. Jump from cap to cap!', x: MUSHROOMS.x, z: MUSHROOMS.z, y: () => gy(MUSHROOMS.x, MUSHROOMS.z) + (MUSH_STEPS + 1) * MUSH_RISE + 1.1, color: 0xfff27a },
  { id: 'feather', name: 'Sky Feather', emoji: '🪶', hint: 'At the top of the old lookout tower. Climb the stairs!', x: TOWER.x, z: TOWER.z, y: () => gy(TOWER.x, TOWER.z) + TOWER_H + 1.1, color: 0x7ad8ff },
  { id: 'tooth', name: 'Dino Tooth', emoji: '🦷', hint: 'Inside the ribs of the giant dinosaur bones.', x: FOSSIL.x + 0.5, z: FOSSIL.z, y: () => gy(FOSSIL.x, FOSSIL.z) + 1.1, color: 0xfff6e0 },
  { id: 'moon', name: 'Moon Stone', emoji: '🌙', hint: 'In the middle of the ring of standing stones.', x: STONES.x, z: STONES.z, y: () => gy(STONES.x, STONES.z) + 1.1, color: 0xb8a8ff },
  { id: 'shell', name: 'Rainbow Shell', emoji: '🐚', hint: 'On the back of the sleeping giant turtle. Hop up from the rock!', x: TURTLE.x, z: TURTLE.z, y: () => gy(TURTLE.x, TURTLE.z) + 2.0 + 1.1, color: 0xff8ad8 },
  { id: 'key', name: 'Tiny Fairy Key', emoji: '🗝️', hint: 'Between the little fairy houses near the top of Wonder Valley.', x: FAIRIES.x, z: FAIRIES.z, y: () => gy(FAIRIES.x, FAIRIES.z) + 1.1, color: 0x9affc8 },
  { id: 'crystal', name: 'Giant Crystal', emoji: '💎', hint: 'In the crystal garden in a corner of Wonder Valley.', x: CRYSTALS.x, z: CRYSTALS.z, y: () => gy(CRYSTALS.x, CRYSTALS.z) + 1.1, color: 0x9ae0ff },
  { id: 'snowglobe', name: 'Snow Globe', emoji: '❄️', hint: 'Halfway up the Snowy Mountain, on the side that faces the Magic Zoo hut.', x: -15, z: -41, y: () => gy(-15, -41) + 1.1, color: 0xe8f4ff },
  { id: 'acorn', name: 'Golden Acorn', emoji: '🌰', hint: 'Next to the Giant Old Oak in the forest.', x: -23, z: 14, y: () => gy(-23, 14) + 1.1, color: 0xd8a24a },
  { id: 'iceegg', name: 'Ice Egg', emoji: '🥚', hint: 'Near the Penguin Colony in Antarctica.', x: -16, z: 330, y: () => gy(-16, 330) + 1.1, color: 0xbfe8ff },
  { id: 'piratecoin', name: 'Pirate Coin', emoji: '🪙', hint: 'On the sandy beach where you land on Jungle Island.', x: 8, z: 622, y: () => gy(8, 622) + 1.1, color: 0xffc83a },
];

/** Glowing, spinning treasures with a soft beam of light so you can spot them from far away. */
export function buildTreasureMeshes(scene: THREE.Scene) {
  const out = new Map<string, THREE.Group>();
  for (const t of TREASURES) {
    const g = new THREE.Group(); g.position.set(t.x, t.y(), t.z);
    const gem = mesh(g, new THREE.OctahedronGeometry(0.42), glow(t.color, 0.9), 0, 0, 0); gem.name = 'gem';
    gem.scale.y = 1.35;
    const ring = mesh(g, new THREE.TorusGeometry(0.62, 0.05, 8, 24), glow(t.color, 0.7), 0, 0, 0); ring.rotation.x = Math.PI / 2; ring.name = 'ring';
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.5, 9, 10, 1, true), new THREE.MeshBasicMaterial({ color: t.color, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide }));
    beam.position.y = 4.4; g.add(beam);
    scene.add(g); out.set(t.id, g);
  }
  return out;
}

// ---- the valley itself ------------------------------------------------------------
export function buildValley(scene: THREE.Scene, collision: CollisionWorld): THREE.MeshStandardMaterial[] {
  const lights: THREE.MeshStandardMaterial[] = [];
  buildGround(scene);
  entryArch(scene, collision);
  hedgeMaze(scene, collision);
  mushroomClimb(scene, collision, lights);
  lookoutTower(scene, collision);
  fossil(scene, collision);
  stoneCircle(scene, collision, lights);
  giantTurtle(scene, collision);
  fairyHouses(scene, collision, lights);
  crystalGarden(scene, collision, lights);
  plants(scene, collision);
  return lights;
}

function buildGround(scene: THREE.Scene) {
  const x0 = -71.5, x1 = 71.5, z0 = VALLEY.minZ - 6, z1 = -141;
  const geo = new THREE.PlaneGeometry(x1 - x0, z1 - z0, 110, Math.round((z1 - z0) / 1.3));
  geo.rotateX(-Math.PI / 2); geo.translate((x0 + x1) / 2, 0, (z0 + z1) / 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const col = new Float32Array(pos.count * 3);
  const a = new THREE.Color(0x7aae4a), b = new THREE.Color(0x5f9a3c), forest = new THREE.Color(0x4f7a2e), path = new THREE.Color(0xb59a70);
  const pink = new THREE.Color(0xe890c8), lilac = new THREE.Color(0xb89ae8), yellow = new THREE.Color(0xf2d45a), c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    pos.setY(i, terrainHeight(x, z));
    const n = fbm(x * 0.07, z * 0.07, 3);
    c.copy(a).lerp(b, n);
    // patches of flowers
    const f = fbm(x * 0.05 + 40, z * 0.05 - 9);
    if (f > 0.6) c.lerp(n > 0.5 ? pink : lilac, smoothstep(0.6, 0.7, f) * 0.6);
    else if (f < 0.32) c.lerp(yellow, smoothstep(0.32, 0.24, f) * 0.45);
    c.lerp(forest, smoothstep(-146, -136, z));
    // the path down the middle
    const pd = Math.abs(x - Math.sin(z * 0.06) * 3) - (1.4 + noise2(x * 0.3, z * 0.3) * 0.6);
    if (z < -140 && z > -236) c.lerp(path, (1 - smoothstep(0, 1.2, pd)) * 0.85);
    c.multiplyScalar(0.92 + noise2(x * 0.3, z * 0.3) * 0.16);
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.computeVertexNormals();
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, pos.getX(i) / 4, pos.getZ(i) / 4);
  const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, map: groundDetailTexture(), roughness: 0.96 }));
  m.receiveShadow = true; scene.add(m);
}

function entryArch(scene: THREE.Scene, collision: CollisionWorld) {
  const x = 0, z = -158, y = gy(x, z);
  const wood = std(0x8a5a32);
  for (const px of [-3.2, 3.2]) { mesh(scene, new THREE.CylinderGeometry(0.28, 0.32, 5, 10), wood, x + px, y + 2.5, z); collision.add({ kind: 'cyl', x: x + px, z, r: 0.4, top: 100, tall: true }); }
  const cols = [0xff4a5a, 0xff9a3a, 0xffe04a, 0x4ad86a, 0x4aa8ff, 0xb06aff];
  cols.forEach((c, k) => { const t = mesh(scene, new THREE.TorusGeometry(3.6 - k * 0.14, 0.08, 6, 30, Math.PI), glow(c, 0.25), x, y + 4.4, z); t.castShadow = false; });
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 1.3), new THREE.MeshStandardMaterial({ map: signTexture(['🌈 Wonder Valley'], 640, 190), roughness: 0.8, side: THREE.DoubleSide }));
  sign.position.set(x, y + 4.2, z); scene.add(sign);
}

// A small hedge maze. # = hedge, . = path. The middle has the Golden Crown.
const MAZE_MAP = [
  '###########',
  '#.....#...#',
  '#.###.#.#.#',
  '#.#...#.#..',
  '#.#.#####.#',
  '#...#...#.#',
  '###.#.#.#.#',
  '#...#.#...#',
  '#.###.#####',
  '#.........#',
  '###########',
];
function hedgeMaze(scene: THREE.Scene, collision: CollisionWorld) {
  const cell = 2.4, n = MAZE_MAP.length, half = (n * cell) / 2;
  const hedge = std(0x3f7a32, 0.95), y = gy(MAZE.x, MAZE.z);
  const geo = new THREE.BoxGeometry(cell, 2.4, cell);
  const cells: [number, number][] = [];
  MAZE_MAP.forEach((row, r) => [...row].forEach((ch, c) => { if (ch === '#') cells.push([r, c]); }));
  const inst = new THREE.InstancedMesh(geo, hedge, cells.length);
  const mtx = new THREE.Matrix4();
  cells.forEach(([r, c], i) => {
    const x = MAZE.x - half + (c + 0.5) * cell, z = MAZE.z - half + (r + 0.5) * cell;
    mtx.makeTranslation(x, y + 1.2, z); inst.setMatrixAt(i, mtx);
    collision.add({ kind: 'box', minX: x - cell / 2, maxX: x + cell / 2, minZ: z - cell / 2, maxZ: z + cell / 2, top: y + 2.6 });
  });
  inst.castShadow = true; inst.receiveShadow = true; scene.add(inst);
  // the middle is row 5, col 5: move the crown spot there
  const mid = TREASURES.find((t) => t.id === 'crown')!;
  mid.x = MAZE.x - half + 5.5 * cell; mid.z = MAZE.z - half + 5.5 * cell;
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.9), new THREE.MeshStandardMaterial({ map: signTexture(['🌿 Hedge Maze'], 512, 176), roughness: 0.8, side: THREE.DoubleSide }));
  sign.position.set(MAZE.x + half + 1.2, y + 2.2, MAZE.z - half + 3.5 * cell); sign.rotation.y = Math.PI / 2; scene.add(sign);
}

function mushroomClimb(scene: THREE.Scene, collision: CollisionWorld, lights: THREE.MeshStandardMaterial[]) {
  const { x: cx, z: cz } = MUSHROOMS, y0 = gy(cx, cz);
  const stem = std(0xf4ecdc, 0.8);
  const capCols = [0xff5a7a, 0xffa84a, 0xffe04a, 0x6ad86a, 0x5aa8ff, 0xc07aff];
  const place = (x: number, z: number, top: number, r: number, k: number) => {
    const s = mesh(scene, new THREE.CylinderGeometry(r * 0.25, r * 0.32, top - y0, 12), stem, x, (y0 + top) / 2, z); void s;
    const capM = glow(capCols[k % capCols.length], 0.35); lights.push(capM);
    const cap = mesh(scene, new THREE.SphereGeometry(r, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), capM, x, top - 0.45, z); cap.scale.y = 0.55;
    for (let d = 0; d < 5; d++) { const a = d * 1.3 + k; mesh(scene, new THREE.SphereGeometry(r * 0.12, 8, 6), std(0xffffff), x + Math.cos(a) * r * 0.6, top - 0.45 + r * 0.38, z + Math.sin(a) * r * 0.6); }
    collision.add({ kind: 'cyl', x, z, r: r * 0.32, top: top - 0.3, tall: true });
    collision.add({ kind: 'cyl', x, z, r: r * 0.95, top, bottom: top - 0.5 });
  };
  for (let i = 0; i < MUSH_STEPS; i++) {
    const a = i * 1.0 + 3.6;
    place(cx + Math.cos(a) * 4.2, cz + Math.sin(a) * 4.2, y0 + (i + 1) * MUSH_RISE, 1.75, i);
  }
  place(cx, cz, y0 + (MUSH_STEPS + 1) * MUSH_RISE, 1.9, MUSH_STEPS);
}

function lookoutTower(scene: THREE.Scene, collision: CollisionWorld) {
  const { x: tx, z: tz } = TOWER, y = gy(tx, tz), top = y + TOWER_H;
  const wood = std(0x8a6440), dark = std(0x5e3b22);
  // platform 4 x 4 on four legs
  const P = { minX: tx - 2, maxX: tx + 2, minZ: tz - 2, maxZ: tz + 2 };
  for (const [lx, lz] of [[P.minX + 0.2, P.minZ + 0.2], [P.maxX - 0.2, P.minZ + 0.2], [P.minX + 0.2, P.maxZ - 0.2], [P.maxX - 0.2, P.maxZ - 0.2]]) {
    mesh(scene, new THREE.BoxGeometry(0.35, TOWER_H, 0.35), dark, lx, y + TOWER_H / 2, lz);
    collision.add({ kind: 'cyl', x: lx, z: lz, r: 0.3, top: top - 0.3, tall: true });
  }
  mesh(scene, new THREE.BoxGeometry(4.2, 0.3, 4.2), wood, tx, top - 0.15, tz);
  collision.add({ kind: 'box', ...P, top, bottom: top - 0.5 });
  // railings (open where the stairs arrive, on the west side)
  const rail = (minX: number, maxX: number, minZ: number, maxZ: number) => {
    mesh(scene, new THREE.BoxGeometry(maxX - minX, 0.9, maxZ - minZ), wood, (minX + maxX) / 2, top + 0.45, (minZ + maxZ) / 2);
    collision.add({ kind: 'box', minX, maxX, minZ, maxZ, top: top + 1.2, bottom: top - 0.2 });
  };
  rail(P.minX, P.maxX, P.minZ - 0.1, P.minZ + 0.05);
  rail(P.maxX - 0.05, P.maxX + 0.1, P.minZ, P.maxZ);
  rail(P.minX, P.maxX, P.maxZ - 0.05, P.maxZ + 0.1);
  rail(P.minX - 0.1, P.minX + 0.05, P.minZ + 1.6, P.maxZ);
  // a little pointy roof on posts
  for (const [lx, lz] of [[P.minX + 0.2, P.minZ + 0.2], [P.maxX - 0.2, P.minZ + 0.2], [P.minX + 0.2, P.maxZ - 0.2], [P.maxX - 0.2, P.maxZ - 0.2]]) mesh(scene, new THREE.BoxGeometry(0.15, 2.6, 0.15), dark, lx, top + 1.3, lz);
  const roof = mesh(scene, new THREE.ConeGeometry(3.2, 1.8, 4), std(0xb0463a), tx, top + 3.5, tz); roof.rotation.y = Math.PI / 4;
  // straight stairs coming up from the west
  const steps = Math.round(TOWER_H / 0.3), run = 0.7, z0 = P.minZ, z1 = P.minZ + 1.5;
  for (let i = 0; i < steps; i++) {
    const x1 = P.minX - (steps - 1 - i) * run, x0 = x1 - run, h = (i + 1) * 0.3;
    mesh(scene, new THREE.BoxGeometry(run, h, z1 - z0), wood, (x0 + x1) / 2, y + h / 2, (z0 + z1) / 2);
    collision.add({ kind: 'box', minX: x0, maxX: x1, minZ: z0, maxZ: z1, top: y + h });
  }
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 0.9), new THREE.MeshStandardMaterial({ map: signTexture(['🔭 Lookout Tower'], 512, 164), roughness: 0.8, side: THREE.DoubleSide }));
  sign.position.set(P.minX - steps * run - 0.8, y + 1.6, z1 + 0.6); scene.add(sign);
}

function fossil(scene: THREE.Scene, collision: CollisionWorld) {
  const { x, z } = FOSSIL, y = gy(x, z);
  const bone = std(0xf2e8d2, 0.7);
  // spine
  for (let i = 0; i < 16; i++) {
    const sx = x - 5 + i * 0.7, sy = y + 2.6 - Math.abs(i - 6) * 0.12 - (i > 11 ? (i - 11) * 0.3 : 0);
    mesh(scene, new THREE.SphereGeometry(0.28, 10, 8), bone, sx, Math.max(y + 0.3, sy), z);
  }
  // ribs
  for (let i = 0; i < 6; i++) { const r = mesh(scene, new THREE.TorusGeometry(1.3 - i * 0.08, 0.1, 6, 16, Math.PI), bone, x - 2.2 + i * 0.75, y + 1.3, z); r.rotation.y = Math.PI / 2; }
  // skull with big teeth
  const skull = mesh(scene, new THREE.BoxGeometry(2.0, 1.0, 1.1), bone, x - 6.2, y + 2.3, z); skull.rotation.z = -0.2;
  for (let i = 0; i < 5; i++) mesh(scene, new THREE.ConeGeometry(0.08, 0.3, 6), bone, x - 7 + i * 0.3, y + 1.7, z + 0.45).rotation.x = Math.PI;
  const eye = mesh(scene, new THREE.SphereGeometry(0.18, 8, 6), std(0x2a2218), x - 6.3, y + 2.5, z + 0.5); void eye;
  // legs
  for (const lx of [-2.6, 1.8]) for (const lz of [-0.7, 0.7]) { mesh(scene, new THREE.CylinderGeometry(0.16, 0.2, 2.2, 8), bone, x + lx, y + 1.1, z + lz); collision.add({ kind: 'cyl', x: x + lx, z: z + lz, r: 0.3, top: y + 2.2 }); }
  collision.add({ kind: 'cyl', x: x - 6.2, z, r: 1.0, top: y + 2.8 });
  // a dig site: sand and a little shovel
  const sand = mesh(scene, new THREE.CylinderGeometry(6.5, 7, 0.12, 24), std(0xd8c08a, 0.95), x - 1.5, y + 0.05, z); sand.castShadow = false;
  const shovel = mesh(scene, new THREE.BoxGeometry(0.08, 1.4, 0.08), std(0x8a5a2a), x + 4, y + 0.7, z + 3); shovel.rotation.z = 0.4;
  mesh(scene, new THREE.BoxGeometry(0.4, 0.5, 0.06), std(0x9aa0a8, 0.4, { metalness: 0.5 }), x + 4.3, y + 0.15, z + 3);
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 0.9), new THREE.MeshStandardMaterial({ map: signTexture(['🦴 Dino Dig'], 512, 164), roughness: 0.8, side: THREE.DoubleSide }));
  sign.position.set(x + 5, y + 1.4, z - 3); scene.add(sign);
}

function stoneCircle(scene: THREE.Scene, collision: CollisionWorld, lights: THREE.MeshStandardMaterial[]) {
  const { x, z } = STONES, y = gy(x, z);
  const stone = std(0x8a8a92, 0.95);
  const rune = glow(0x7ab8ff, 0.5); lights.push(rune);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2, sx = x + Math.cos(a) * 6, sz = z + Math.sin(a) * 6;
    const s = mesh(scene, new THREE.BoxGeometry(1.2, 3 + (i % 3) * 0.4, 0.6), stone, sx, y + 1.5, sz); s.rotation.y = -a + Math.PI / 2;
    const r = mesh(scene, new THREE.CircleGeometry(0.22, 12), rune, sx - Math.cos(a) * 0.31, y + 2.0, sz - Math.sin(a) * 0.31); r.rotation.y = -a - Math.PI / 2; r.castShadow = false;
    collision.add({ kind: 'cyl', x: sx, z: sz, r: 0.7, top: y + 3.2 });
  }
  const alt = mesh(scene, new THREE.CylinderGeometry(1.1, 1.3, 0.4, 16), stone, x, y + 0.2, z); void alt;
}

function giantTurtle(scene: THREE.Scene, collision: CollisionWorld) {
  const { x, z } = TURTLE, y = gy(x, z);
  const skin = std(0x7aa85a, 0.8), shellM = std(0x4a7a3a, 0.7), spot = std(0x8ab84a, 0.7);
  const shell = mesh(scene, new THREE.SphereGeometry(3, 24, 14, 0, Math.PI * 2, 0, Math.PI / 2), shellM, x, y + 0.4, z); shell.scale.y = 0.55;
  for (let i = 0; i < 7; i++) { const a = (i / 7) * Math.PI * 2; const p = mesh(scene, new THREE.CircleGeometry(0.6, 6), spot, x + Math.cos(a) * 1.6, y + 1.55, z + Math.sin(a) * 1.6); p.lookAt(x + Math.cos(a) * 4, y + 6, z + Math.sin(a) * 4); }
  mesh(scene, new THREE.CircleGeometry(0.8, 6), spot, x, y + 2.06, z).rotation.x = -Math.PI / 2;
  const head = mesh(scene, new THREE.SphereGeometry(0.9, 16, 12), skin, x, y + 0.9, z - 3.5); head.scale.z = 1.2;
  for (const ex of [-0.4, 0.4]) { mesh(scene, new THREE.SphereGeometry(0.12, 8, 6), std(0x222222), x + ex, y + 1.15, z - 4.4); }
  for (const [lx, lz] of [[-2.2, -1.8], [2.2, -1.8], [-2.2, 1.8], [2.2, 1.8]]) mesh(scene, new THREE.SphereGeometry(0.7, 12, 8), skin, x + lx, y + 0.35, z + lz).scale.y = 0.6;
  collision.add({ kind: 'cyl', x, z, r: 2.8, top: y + 2.0 });
  collision.add({ kind: 'cyl', x, z: z - 3.5, r: 0.9, top: y + 1.8 });
  // a rock to hop up from
  mesh(scene, new THREE.DodecahedronGeometry(0.9), std(0x8a857c, 0.95), x + 3.4, y + 0.5, z + 0.6);
  collision.add({ kind: 'cyl', x: x + 3.4, z: z + 0.6, r: 0.8, top: y + 1.1 });
  const zz = mesh(scene, new THREE.PlaneGeometry(1.2, 0.6), new THREE.MeshBasicMaterial({ map: signTexture(['Z z z'], 256, 128), transparent: true, side: THREE.DoubleSide }), x, y + 2.8, z - 4.2); zz.castShadow = false;
}

function fairyHouses(scene: THREE.Scene, collision: CollisionWorld, lights: THREE.MeshStandardMaterial[]) {
  const { x, z } = FAIRIES, y = gy(x, z);
  const capCols = [0xe43a4a, 0x4a8ae4, 0xe4a03a, 0xb04ae4, 0x3ab48a];
  const win = glow(0xffd98a, 0.8); lights.push(win);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.3, hx = x + Math.cos(a) * 3.4, hz = z + Math.sin(a) * 3.4;
    mesh(scene, new THREE.CylinderGeometry(0.55, 0.65, 1.2, 14), std(0xf4ecdc), hx, y + 0.6, hz);
    const cap = mesh(scene, new THREE.SphereGeometry(0.95, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), std(capCols[i]), hx, y + 1.15, hz); cap.scale.y = 0.75;
    for (let d = 0; d < 4; d++) { const b = d * 1.6 + i; mesh(scene, new THREE.SphereGeometry(0.1, 6, 5), std(0xffffff), hx + Math.cos(b) * 0.55, y + 1.65, hz + Math.sin(b) * 0.55); }
    // door and window face the middle
    const dx = -Math.cos(a), dz = -Math.sin(a);
    const door = mesh(scene, new THREE.BoxGeometry(0.32, 0.55, 0.05), std(0x7a4a2a), hx + dx * 0.6, y + 0.3, hz + dz * 0.6); door.lookAt(x, y + 0.3, z);
    const w = mesh(scene, new THREE.CircleGeometry(0.13, 10), win, hx + dx * 0.62 + dz * 0.3, y + 0.85, hz + dz * 0.62 - dx * 0.3); w.lookAt(x, y + 0.85, z);
    collision.add({ kind: 'cyl', x: hx, z: hz, r: 0.8, top: y + 1.8 });
  }
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.8), new THREE.MeshStandardMaterial({ map: signTexture(['🧚 Fairy Village'], 512, 158), roughness: 0.8, side: THREE.DoubleSide }));
  sign.position.set(x - 5.5, y + 1.4, z + 1.5); sign.rotation.y = Math.PI / 2; scene.add(sign);
}

function crystalGarden(scene: THREE.Scene, collision: CollisionWorld, lights: THREE.MeshStandardMaterial[]) {
  const { x, z } = CRYSTALS, y = gy(x, z);
  const cols = [0x9ae0ff, 0xd8a0ff, 0xff9ad8, 0xa0ffd8];
  const r = rng(77);
  for (let i = 0; i < 11; i++) {
    const a = (i / 11) * Math.PI * 2, d = 3 + r() * 1.8, s = 0.5 + r() * 0.7;
    const m = new THREE.MeshStandardMaterial({ color: cols[i % 4], emissive: cols[i % 4], emissiveIntensity: 0.55, transparent: true, opacity: 0.88, roughness: 0.1 }); lights.push(m);
    const c = mesh(scene, new THREE.OctahedronGeometry(s), m, x + Math.cos(a) * d, y + s * 1.8, z + Math.sin(a) * d);
    c.scale.y = 2.4; c.rotation.z = (r() - 0.5) * 0.5;
    collision.add({ kind: 'cyl', x: x + Math.cos(a) * d, z: z + Math.sin(a) * d, r: s * 0.8, top: y + s * 3.5 });
  }
}

function plants(scene: THREE.Scene, collision: CollisionWorld) {
  const r = rng(424);
  const trunkM = std(0x7a5534), leafCols = [0x5fa83a, 0x7ab84a, 0xe890c8, 0xf2b8d8];
  const busy = (x: number, z: number, pad: number) => [MAZE, MUSHROOMS, TOWER, FOSSIL, STONES, TURTLE, FAIRIES, CRYSTALS].some((p) => Math.hypot(p.x - x, p.z - z) < (p === MAZE ? 17 : p === TOWER ? 14 : 10) + pad)
    || Math.abs(x - Math.sin(z * 0.06) * 3) < 4 + pad || z > -152 || z < VALLEY.minZ + 2 || Math.abs(x) > 60;
  // round trees, some with pink blossom
  let made = 0;
  for (let k = 0; k < 400 && made < 40; k++) {
    const x = -60 + r() * 120, z = VALLEY.minZ + r() * (VALLEY.maxZ - VALLEY.minZ);
    if (busy(x, z, 1.5)) continue;
    const y = gy(x, z), h = 2.2 + r() * 1.5;
    mesh(scene, new THREE.CylinderGeometry(0.18, 0.26, h, 8), trunkM, x, y + h / 2, z);
    const crown = mesh(scene, new THREE.IcosahedronGeometry(1.4 + r() * 0.6, 1), std(leafCols[Math.floor(r() * 4)], 0.9), x, y + h + 0.9, z); crown.scale.y = 0.85;
    collision.add({ kind: 'cyl', x, z, r: 0.35, top: y + h + 2, tall: true });
    made++;
  }
  // little flowers everywhere (one instanced mesh)
  const flowerCols = [0xff5a8a, 0xffe04a, 0xb88aff, 0xffffff, 0xff9a4a];
  const geo = new THREE.IcosahedronGeometry(0.13, 0);
  const pts: [number, number, number][] = [];
  for (let k = 0; k < 2600 && pts.length < 900; k++) { const x = -62 + r() * 124, z = VALLEY.minZ + r() * (VALLEY.maxZ - VALLEY.minZ + 4); if (!busy(x, z, -6) || r() < 0.3) pts.push([x, z, Math.floor(r() * 5)]); }
  const inst = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ roughness: 0.7 }), pts.length);
  const mtx = new THREE.Matrix4(), col = new THREE.Color();
  pts.forEach(([x, z, c], i) => { mtx.makeTranslation(x, gy(x, z) + 0.15, z); inst.setMatrixAt(i, mtx); inst.setColorAt(i, col.setHex(flowerCols[c])); });
  scene.add(inst);
}

/** Treasures that sit high up use these to check you're on the right level. */
export const TREASURE_NEAR = 1.6;
void MOUNTAIN;
