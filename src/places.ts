// Ten more places to explore all around the world, each hiding a treasure for the Explorer's Treasure Hunt.
import * as THREE from 'three';
import { terrainHeight, CollisionWorld, WATER_LEVEL } from './terrain';
import { PLACES } from './layout';
import { TREASURES } from './valley';

const std = (color: number, rough = 0.85, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) => new THREE.MeshStandardMaterial({ color, roughness: rough, ...extra });
const glow = (color: number, i = 0.6) => new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: i, roughness: 0.4 });
const gy = (x: number, z: number) => terrainHeight(x, z);

function mesh(parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number) {
  const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; parent.add(m); return m;
}
/** A solid box you can stand on (and bump into). */
function block(scene: THREE.Scene, collision: CollisionWorld, mat: THREE.Material, minX: number, maxX: number, minZ: number, maxZ: number, bottom: number, top: number) {
  mesh(scene, new THREE.BoxGeometry(maxX - minX, top - bottom, maxZ - minZ), mat, (minX + maxX) / 2, (bottom + top) / 2, (minZ + maxZ) / 2);
  collision.add({ kind: 'box', minX, maxX, minZ, maxZ, top });
}

// ---- how high each place is (the treasures need this too) -----------------------------
const P = PLACES;
const PYR = { x: P.pyramid.x, z: P.pyramid.z, layers: 6, rise: 1.2, step: 1.5, half: 9 };
const pyrBase = () => gy(PYR.x, PYR.z) - 0.2;
const PYR_TOP = PYR.layers * PYR.rise;
const SHIP_DECK = WATER_LEVEL + 1.2;
const TEMPLE_H = 3.0;
const templeBase = () => gy(P.temple.x, P.temple.z);
const ICE_TOP = 3.0;
const PUMPKIN_TOP = 2.2;
const POND = -0.6; // the Frog Pond's water line

TREASURES.push(
  { id: 'scarab', name: 'Golden Scarab', emoji: '🪲', hint: 'On the very top of the Ancient Pyramid in the savanna. Climb the stairs!', x: PYR.x, z: PYR.z, y: () => pyrBase() + PYR_TOP + 1.1, color: 0xffcf3a },
  { id: 'compass', name: 'Sky Compass', emoji: '🧭', hint: 'Inside the basket of the hot-air balloon in Wonder Valley.', x: P.balloon.x, z: P.balloon.z, y: () => gy(P.balloon.x, P.balloon.z) + 0.3 + 1.1, color: 0xff9a5a },
  { id: 'parrot', name: 'Parrot Feather', emoji: '🦜', hint: 'On the deck of the old sunken pirate ship in the swamp.', x: P.ship.x + 1.5, z: P.ship.z, y: () => SHIP_DECK + 1.1, color: 0x5aff8a },
  { id: 'lantern', name: 'Firefly Lantern', emoji: '🏮', hint: 'In the middle of the Firefly Grove, deep in the swamp. It glows at night!', x: P.fireflies.x, z: P.fireflies.z, y: () => gy(P.fireflies.x, P.fireflies.z) + 0.6 + 1.1, color: 0xfff07a },
  { id: 'pumpkin', name: 'Golden Pumpkin Seed', emoji: '🎃', hint: 'On top of the GIANT pumpkin in the village Pumpkin Patch.', x: P.pumpkins.x, z: P.pumpkins.z, y: () => gy(P.pumpkins.x, P.pumpkins.z) + PUMPKIN_TOP + 1.1, color: 0xff9a2a },
  { id: 'mitten', name: 'Cosy Mitten', emoji: '🧤', hint: 'Inside the igloo in Antarctica. Walk in through the little tunnel.', x: P.igloo.x, z: P.igloo.z, y: () => gy(P.igloo.x, P.igloo.z) + 1.0, color: 0xff6a8a },
  { id: 'tusk', name: 'Mammoth Tusk', emoji: '🦣', hint: 'On top of the big ice block with the frozen mammoth inside, in Antarctica.', x: P.mammoth.x, z: P.mammoth.z, y: () => gy(P.mammoth.x, P.mammoth.z) + ICE_TOP + 1.1, color: 0xf6ecd8 },
  { id: 'jade', name: 'Jade Monkey', emoji: '🐒', hint: 'At the top of the old Jungle Temple on Jungle Island.', x: P.temple.x, z: P.temple.z, y: () => templeBase() + TEMPLE_H + 1.1, color: 0x3adf8a },
  { id: 'map', name: 'Treasure Map', emoji: '🗺️', hint: 'Next to the treasure chest in the Pirate Cove on Jungle Island.', x: P.cove.x, z: P.cove.z, y: () => gy(P.cove.x, P.cove.z) + 1.1, color: 0xe8c87a },
  { id: 'lily', name: 'Lucky Lily Flower', emoji: '🪷', hint: 'On the biggest lily pad in the Frog Pond (near the Snowy Mountain). Hop across the pads!', x: P.frogpond.x, z: P.frogpond.z, y: () => POND + 0.12 + 1.1, color: 0xff8ad0 },
);

export function buildPlaces(scene: THREE.Scene, collision: CollisionWorld): THREE.MeshStandardMaterial[] {
  const lights: THREE.MeshStandardMaterial[] = [];
  pyramid(scene, collision);
  balloon(scene, collision);
  pirateShip(scene, collision, lights);
  fireflyGrove(scene, collision, lights);
  pumpkinPatch(scene, collision, lights);
  igloo(scene, collision);
  frozenMammoth(scene, collision);
  jungleTemple(scene, collision, lights);
  pirateCove(scene, collision);
  frogPond(scene, collision);
  return lights;
}

/** Straight stairs (rise 0.3, run 0.7 so every animal can walk up) going up towards -x or +x etc. */
function stairs(scene: THREE.Scene, collision: CollisionWorld, mat: THREE.Material, base: number, height: number,
  topX: number, topZ: number, dirX: number, dirZ: number, width: number) {
  const n = Math.round(height / 0.3), run = 0.7;
  for (let i = 0; i < n; i++) {
    const h = height - i * 0.3;            // step i is i steps down from the top
    const d0 = i * run, d1 = (i + 1) * run; // distance out from the top edge
    const ax = topX + dirX * d0, az = topZ + dirZ * d0, bx = topX + dirX * d1, bz = topZ + dirZ * d1;
    const minX = dirX ? Math.min(ax, bx) : topX - width / 2, maxX = dirX ? Math.max(ax, bx) : topX + width / 2;
    const minZ = dirZ ? Math.min(az, bz) : topZ - width / 2, maxZ = dirZ ? Math.max(az, bz) : topZ + width / 2;
    block(scene, collision, mat, minX, maxX, minZ, maxZ, base - 0.5, base + h);
  }
  return n * run;
}

// 1. Ancient Pyramid (savanna)
function pyramid(scene: THREE.Scene, collision: CollisionWorld) {
  const { x, z } = PYR, y = pyrBase();
  const sand = [std(0xd8b46a, 0.95), std(0xcaa458, 0.95)];
  for (let k = 0; k < PYR.layers; k++) {
    const h = PYR.half - k * PYR.step;
    block(scene, collision, sand[k % 2], x - h, x + h, z - h, z + h, y + k * PYR.rise - (k ? 0 : 0.6), y + (k + 1) * PYR.rise);
  }
  // golden altar on top (low, so you can stand next to it)
  mesh(scene, new THREE.BoxGeometry(1, 0.3, 1), std(0xffcc44, 0.3, { metalness: 0.6 }), x - 0.8, y + PYR_TOP + 0.15, z - 0.8);
  // stairs up the east face
  stairs(scene, collision, std(0xe6c47e, 0.9), y, PYR_TOP, x + PYR.half - (PYR.layers - 1) * PYR.step, z, 1, 0, 2.2);
  // palm-ish torches at the bottom corners
  for (const [cx, cz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    const px = x + cx * (PYR.half + 1.5), pz = z + cz * (PYR.half + 1.5), py = gy(px, pz);
    mesh(scene, new THREE.CylinderGeometry(0.15, 0.2, 2, 8), std(0x6a4a2a), px, py + 1, pz);
    mesh(scene, new THREE.ConeGeometry(0.3, 0.6, 8), glow(0xff8a2a, 0.9), px, py + 2.3, pz);
    collision.add({ kind: 'cyl', x: px, z: pz, r: 0.3, top: py + 2.4 });
  }
}

// 2. Hot-air balloon (Wonder Valley)
function balloon(scene: THREE.Scene, collision: CollisionWorld) {
  const { x, z } = P.balloon, y = gy(x, z);
  const wicker = std(0xb07a3a, 0.9);
  const half = 1.3, wall = 0.15, rim = y + 1.1;
  mesh(scene, new THREE.BoxGeometry(half * 2, 0.3, half * 2), wicker, x, y + 0.15, z);
  collision.add({ kind: 'box', minX: x - half, maxX: x + half, minZ: z - half, maxZ: z + half, top: y + 0.3 });
  block(scene, collision, wicker, x - half, x + half, z - half, z - half + wall, y, rim);
  block(scene, collision, wicker, x - half, x + half, z + half - wall, z + half, y, rim);
  block(scene, collision, wicker, x - half, x - half + wall, z - half, z + half, y, rim);
  block(scene, collision, wicker, x + half - wall, x + half, z - half, z + half, y, rim);
  // a crate to hop on first
  block(scene, collision, std(0x8a6440), x + half + 0.2, x + half + 1.2, z - 0.5, z + 0.5, y - 0.3, y + 0.6);
  // ropes and the big striped balloon
  const rope = std(0x5a4a3a);
  for (const [cx, cz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    const r = mesh(scene, new THREE.CylinderGeometry(0.03, 0.03, 4.4, 4), rope, x + cx * 1.6, y + 3.2, z + cz * 1.6);
    r.rotation.z = -cx * 0.12; r.rotation.x = cz * 0.12;
  }
  const colors = [0xff5a5a, 0xffd34a, 0x5ab0ff, 0x7adf7a, 0xc87aff, 0xff9a3a];
  for (let i = 0; i < 6; i++) {
    const seg = mesh(scene, new THREE.SphereGeometry(3.6, 8, 12, (i / 6) * Math.PI * 2, Math.PI / 3), std(colors[i], 0.6), x, y + 8.6, z);
    seg.scale.y = 1.15; seg.castShadow = false;
  }
  mesh(scene, new THREE.CylinderGeometry(1.0, 1.6, 1.2, 12, 1, true), std(colors[0], 0.6, { side: THREE.DoubleSide }), x, y + 5.0, z);
  // tied down with a peg
  mesh(scene, new THREE.CylinderGeometry(0.1, 0.1, 0.8, 6), std(0x6a4a2a), x - 3, y + 0.4, z);
}

// 3. Sunken pirate ship (swamp)
function pirateShip(scene: THREE.Scene, collision: CollisionWorld, lights: THREE.MeshStandardMaterial[]) {
  const { x, z } = P.ship, deck = SHIP_DECK;
  const wood = std(0x6a4426), dark = std(0x3e2614);
  const L = 5.5, W = 1.9;
  // the hull, a little tipped over
  const hull = mesh(scene, new THREE.BoxGeometry(L * 2, 2.4, W * 2), dark, x, deck - 1.2, z); hull.rotation.x = 0.04;
  const bow = mesh(scene, new THREE.ConeGeometry(W, 2.6, 4), dark, x + L + 1.1, deck - 1.0, z); bow.rotation.z = -Math.PI / 2; bow.rotation.x = Math.PI / 4; bow.scale.set(1, 1, 0.8);
  mesh(scene, new THREE.BoxGeometry(L * 2, 0.12, W * 2 - 0.2), wood, x, deck - 0.06, z);
  collision.add({ kind: 'box', minX: x - L, maxX: x + L, minZ: z - W, maxZ: z + W, top: deck });
  // low rails along the sides
  block(scene, collision, wood, x - L, x + L, z - W - 0.08, z - W + 0.08, deck, deck + 0.5);
  block(scene, collision, wood, x - L, x + 0.6, z + W - 0.08, z + W + 0.08, deck, deck + 0.5); // gap for the steps
  block(scene, collision, wood, x + 2.4, x + L, z + W - 0.08, z + W + 0.08, deck, deck + 0.5);
  // the captain's cabin at the back
  block(scene, collision, wood, x - L, x - L + 2.4, z - W, z + W, deck, deck + 1.0);
  const win = mesh(scene, new THREE.PlaneGeometry(0.5, 0.4), glow(0xffc85a, 0.7), x - L + 2.42, deck + 0.6, z); win.rotation.y = Math.PI / 2; lights.push(win.material as THREE.MeshStandardMaterial);
  // mast and a tattered sail with a skull
  mesh(scene, new THREE.CylinderGeometry(0.14, 0.18, 7, 8), dark, x, deck + 3.5, z);
  collision.add({ kind: 'cyl', x, z, r: 0.25, top: deck + 7, tall: true });
  const sail = mesh(scene, new THREE.PlaneGeometry(3.2, 2.6, 4, 4), std(0xe8dcc0, 0.95, { side: THREE.DoubleSide }), x, deck + 4.4, z); sail.rotation.y = Math.PI / 2;
  mesh(scene, new THREE.SphereGeometry(0.35, 10, 8), std(0x222222), x + 0.03, deck + 4.6, z).scale.x = 0.2;
  const flag = mesh(scene, new THREE.PlaneGeometry(0.9, 0.6), std(0x1a1a1a, 0.9, { side: THREE.DoubleSide }), x, deck + 7.1, z + 0.45); flag.rotation.y = Math.PI / 2;
  // steps up out of the water on the south side (rise 0.3)
  stairs(scene, collision, wood, WATER_LEVEL - 0.6, deck - (WATER_LEVEL - 0.6), x + 1.5, z + W + 0.08, 0, 1, 1.6);
  // a treasure chest on deck
  mesh(scene, new THREE.BoxGeometry(0.9, 0.55, 0.6), std(0x8a5a2a), x + 3, deck + 0.28, z);
  mesh(scene, new THREE.BoxGeometry(0.95, 0.08, 0.65), std(0xffcc44, 0.3, { metalness: 0.6 }), x + 3, deck + 0.4, z);
  // some barrels floating about
  for (const [bx, bz] of [[-8, 3], [7, -4], [-3, -5]]) mesh(scene, new THREE.CylinderGeometry(0.45, 0.45, 0.9, 10), wood, x + bx, WATER_LEVEL + 0.1, z + bz).rotation.z = 1.2;
}

// 4. Firefly Grove (swamp)
function fireflyGrove(scene: THREE.Scene, collision: CollisionWorld, lights: THREE.MeshStandardMaterial[]) {
  const { x, z } = P.fireflies, y = gy(x, z);
  const bark = std(0x4a3a2a), leaf = std(0x3a6a3a, 0.9);
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + 0.3, tx = x + Math.cos(a) * 6.5, tz = z + Math.sin(a) * 6.5, ty = gy(tx, tz);
    mesh(scene, new THREE.CylinderGeometry(0.25, 0.4, 4, 8), bark, tx, ty + 2, tz);
    const c = mesh(scene, new THREE.SphereGeometry(2.0, 10, 8), leaf, tx, ty + 4.6, tz); c.scale.y = 0.7;
    // droopy willow strands
    for (let j = 0; j < 6; j++) { const b = (j / 6) * Math.PI * 2; mesh(scene, new THREE.CylinderGeometry(0.06, 0.02, 2.4, 4), leaf, tx + Math.cos(b) * 1.7, ty + 3.2, tz + Math.sin(b) * 1.7); }
    collision.add({ kind: 'cyl', x: tx, z: tz, r: 0.45, top: ty + 4, tall: true });
  }
  // lots of little fireflies
  const fly = glow(0xfff07a, 1.2); lights.push(fly);
  const g = new THREE.SphereGeometry(0.07, 6, 4);
  for (let i = 0; i < 70; i++) {
    const a = Math.random() * Math.PI * 2, r = Math.random() * 7.5, fx = x + Math.cos(a) * r, fz = z + Math.sin(a) * r;
    const f = new THREE.Mesh(g, fly); f.position.set(fx, gy(fx, fz) + 0.6 + Math.random() * 3.5, fz); scene.add(f);
  }
  // a mossy stump in the middle
  mesh(scene, new THREE.CylinderGeometry(0.8, 1.0, 0.6, 12), std(0x5a6a3a), x, y + 0.3, z);
  collision.add({ kind: 'cyl', x, z, r: 0.9, top: y + 0.6 });
  // glowing mushrooms
  const shroom = glow(0x7ad8ff, 0.8); lights.push(shroom);
  for (let i = 0; i < 9; i++) { const a = i * 0.7, mx = x + Math.cos(a) * (2 + (i % 3)), mz = z + Math.sin(a) * (2 + (i % 3)); const cap = mesh(scene, new THREE.SphereGeometry(0.22, 8, 6, 0, Math.PI * 2, 0, Math.PI / 2), shroom, mx, gy(mx, mz) + 0.22, mz); cap.castShadow = false; mesh(scene, new THREE.CylinderGeometry(0.05, 0.06, 0.22, 5), std(0xeeeedd), mx, gy(mx, mz) + 0.11, mz); }
}

// 5. Pumpkin Patch (village)
function pumpkinPatch(scene: THREE.Scene, collision: CollisionWorld, lights: THREE.MeshStandardMaterial[]) {
  const { x, z } = P.pumpkins, y = gy(x, z);
  const orange = std(0xff8a1a, 0.7), stem = std(0x4a6a2a);
  const pumpkin = (px: number, pz: number, r: number, solid = true) => {
    const py = gy(px, pz);
    const p = mesh(scene, new THREE.SphereGeometry(r, 16, 10), orange, px, py + r * 0.75, pz); p.scale.y = 0.75;
    mesh(scene, new THREE.CylinderGeometry(r * 0.08, r * 0.1, r * 0.35, 6), stem, px, py + r * 1.5, pz);
    if (solid) collision.add({ kind: 'cyl', x: px, z: pz, r: r * 0.9, top: py + r * 1.5 });
  };
  // the GIANT pumpkin, with a smaller one to hop up from
  const R = PUMPKIN_TOP / 1.5;
  const big = mesh(scene, new THREE.SphereGeometry(R, 24, 14), orange, x, y + R * 0.75, z); big.scale.set(1.2, 0.75, 1.2);
  collision.add({ kind: 'cyl', x, z, r: R * 1.1, top: y + PUMPKIN_TOP });
  pumpkin(x + R * 1.3 + 0.9, z + 0.4, 0.75);
  // a happy jack-o-lantern face
  const face = glow(0xffd04a, 0.9); lights.push(face);
  for (const ex of [-0.45, 0.45]) mesh(scene, new THREE.ConeGeometry(0.2, 0.3, 3), face, x + ex, y + R * 0.9, z + R * 1.17);
  const smile = mesh(scene, new THREE.TorusGeometry(0.4, 0.08, 6, 12, Math.PI), face, x, y + R * 0.55, z + R * 1.15); smile.rotation.z = Math.PI;
  // lots of little pumpkins (just to look at)
  for (let i = 0; i < 14; i++) { const a = i * 2.4, r = 3.5 + (i % 3) * 0.9; pumpkin(x + Math.cos(a) * r, z + Math.sin(a) * r, 0.3 + (i % 4) * 0.08, false); }
  // a friendly scarecrow
  const sx = x - 4, sz = z - 2.5, sy = gy(sx, sz);
  mesh(scene, new THREE.CylinderGeometry(0.07, 0.07, 2.6, 6), std(0x6a4a2a), sx, sy + 1.3, sz);
  mesh(scene, new THREE.CylinderGeometry(0.06, 0.06, 1.8, 6), std(0x6a4a2a), sx, sy + 1.9, sz).rotation.z = Math.PI / 2;
  mesh(scene, new THREE.BoxGeometry(0.7, 0.8, 0.3), std(0x3a6ab0), sx, sy + 1.7, sz);
  mesh(scene, new THREE.SphereGeometry(0.3, 10, 8), std(0xe8d08a), sx, sy + 2.4, sz);
  mesh(scene, new THREE.ConeGeometry(0.45, 0.4, 10), std(0x8a6a2a), sx, sy + 2.75, sz);
  collision.add({ kind: 'cyl', x: sx, z: sz, r: 0.3, top: sy + 2.6 });
}

// 6. Igloo (Antarctica)
/** The igloo's walls turn see-through while you're inside, so you can still see yourself. */
export const IGLOO_WALLS: THREE.MeshStandardMaterial[] = [];
export function updateIgloo(px: number, pz: number) {
  const inside = Math.hypot(px - P.igloo.x, pz - (P.igloo.z + 1)) < 4.2;
  for (const m of IGLOO_WALLS) { m.opacity += ((inside ? 0.3 : 1) - m.opacity) * 0.15; m.depthWrite = m.opacity > 0.95; }
}
function igloo(scene: THREE.Scene, collision: CollisionWorld) {
  const { x, z } = P.igloo, y = gy(x, z) - 0.1;
  const snow = std(0xf4f8ff, 0.6), R = 3.0;
  const iceWall = new THREE.MeshStandardMaterial({ color: 0xf4f8ff, roughness: 0.6, side: THREE.DoubleSide, transparent: true });
  IGLOO_WALLS.push(iceWall);
  mesh(scene, new THREE.SphereGeometry(R, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), iceWall, x, y, z);
  // ice-block lines
  for (let k = 1; k < 4; k++) { const r = mesh(scene, new THREE.TorusGeometry(R * Math.cos(k * 0.38), 0.04, 4, 32), std(0xc8dcf0), x, y + R * Math.sin(k * 0.38), z); r.rotation.x = Math.PI / 2; }
  // a ring of colliders for the walls, with a gap for the tunnel on the +z side
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2; if (Math.abs(a - Math.PI / 2) < 0.4) continue;
    collision.add({ kind: 'cyl', x: x + Math.cos(a) * (R - 0.2), z: z + Math.sin(a) * (R - 0.2), r: 0.45, top: y + 3, tall: true });
  }
  // the tunnel
  const tun = mesh(scene, new THREE.CylinderGeometry(1.2, 1.2, 2.2, 14, 1, true, Math.PI / 2, Math.PI), iceWall, x, y, z + R + 0.6);
  tun.rotation.x = Math.PI / 2;
  for (const s of [-1, 1]) collision.add({ kind: 'box', minX: x + s * 1.05 - 0.15, maxX: x + s * 1.05 + 0.15, minZ: z + R - 0.6, maxZ: z + R + 1.7, top: y + 1.4, tall: true });
  // inside: a fur rug and a little ice table
  const rug = mesh(scene, new THREE.CircleGeometry(1.3, 20), std(0xb08a5a, 1), x, y + 0.13, z); rug.rotation.x = -Math.PI / 2; rug.castShadow = false;
  mesh(scene, new THREE.BoxGeometry(0.6, 0.5, 0.6), std(0xbfe4ff, 0.2, { transparent: true, opacity: 0.8 }), x - 1.6, y + 0.25, z - 0.6);
  void snow;
}

// 7. Frozen Mammoth (Antarctica)
function frozenMammoth(scene: THREE.Scene, collision: CollisionWorld) {
  const { x, z } = P.mammoth, y = gy(x, z) - 0.2;
  const fur = std(0x7a4a2a, 0.95), tuskM = std(0xf6ecd8, 0.5);
  // the mammoth (inside the ice)
  const body = mesh(scene, new THREE.SphereGeometry(1.4, 14, 10), fur, x, y + 1.6, z); body.scale.set(1.3, 1, 1);
  mesh(scene, new THREE.SphereGeometry(0.85, 12, 10), fur, x + 1.8, y + 2.0, z);
  const trunk = mesh(scene, new THREE.CylinderGeometry(0.15, 0.25, 1.4, 8), fur, x + 2.45, y + 1.3, z); trunk.rotation.z = 0.25;
  for (const s of [-1, 1]) { const t = mesh(scene, new THREE.TorusGeometry(0.6, 0.08, 6, 12, Math.PI * 0.8), tuskM, x + 2.3, y + 1.4, z + s * 0.4); t.rotation.y = Math.PI / 2; t.rotation.z = Math.PI * 1.1; }
  for (const [lx, lz] of [[-0.9, -0.6], [-0.9, 0.6], [0.9, -0.6], [0.9, 0.6]]) mesh(scene, new THREE.CylinderGeometry(0.28, 0.3, 1.0, 8), fur, x + lx, y + 0.5, z + lz);
  for (const s of [-1, 1]) mesh(scene, new THREE.SphereGeometry(0.08, 6, 4), std(0x111111), x + 2.3, y + 2.25, z + s * 0.35);
  // the big ice block around it
  const ice = new THREE.MeshStandardMaterial({ color: 0xa8dcff, roughness: 0.1, metalness: 0.1, transparent: true, opacity: 0.45, depthWrite: false });
  const m = mesh(scene, new THREE.BoxGeometry(6.4, ICE_TOP + 0.2, 4), ice, x + 0.3, y + ICE_TOP / 2 - 0.1, z); m.castShadow = false;
  collision.add({ kind: 'box', minX: x - 2.9, maxX: x + 3.5, minZ: z - 2, maxZ: z + 2, top: gy(x, z) + ICE_TOP });
  // ice steps to jump up (each one a jump high)
  const top = gy(x, z) + ICE_TOP;
  const stepM = new THREE.MeshStandardMaterial({ color: 0xc8ecff, roughness: 0.15, transparent: true, opacity: 0.8 });
  block(scene, collision, stepM, x - 1, x + 0.6, z + 3.4, z + 4.8, y - 0.5, top - 2.0);
  block(scene, collision, stepM, x - 1, x + 0.6, z + 2, z + 3.4, y - 0.5, top - 1.0);
}

// 8. Jungle Temple (Jungle Island)
function jungleTemple(scene: THREE.Scene, collision: CollisionWorld, lights: THREE.MeshStandardMaterial[]) {
  const { x, z } = P.temple, y = templeBase(), top = y + TEMPLE_H;
  const stone = std(0x8a9a7a, 0.95), moss = std(0x5a8a4a, 0.95);
  const H = 4;
  block(scene, collision, stone, x - H, x + H, z - H, z + H, y - 1.5, top);
  mesh(scene, new THREE.BoxGeometry(H * 2 + 0.1, 0.25, H * 2 + 0.1), moss, x, top - 0.6, z);
  // stairs up the south side (towards the beach)
  stairs(scene, collision, stone, y, TEMPLE_H, x, z + H, 0, 1, 2.6);
  // pillars and a roof on top
  for (const [cx, cz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const px = x + cx * (H - 0.6), pz = z + cz * (H - 0.6);
    mesh(scene, new THREE.CylinderGeometry(0.35, 0.4, 3, 10), stone, px, top + 1.5, pz);
    collision.add({ kind: 'cyl', x: px, z: pz, r: 0.4, top: top + 3, bottom: top - 0.1, tall: true });
  }
  mesh(scene, new THREE.BoxGeometry(H * 2, 0.5, H * 2), stone, x, top + 3.25, z);
  const roof = mesh(scene, new THREE.ConeGeometry(H * 1.3, 2.2, 4), moss, x, top + 4.6, z); roof.rotation.y = Math.PI / 4;
  // glowing green eyes of a stone monkey face on the front
  const eyes = glow(0x3aff8a, 0.9); lights.push(eyes);
  for (const s of [-1, 1]) mesh(scene, new THREE.SphereGeometry(0.22, 8, 6), eyes, x + s * 2.6, y + 2.0, z + H + 0.05);
  mesh(scene, new THREE.CircleGeometry(1.0, 16), std(0x6a7a5a), x - 2.6, y + 1.8, z + H + 0.02);
  mesh(scene, new THREE.CircleGeometry(1.0, 16), std(0x6a7a5a), x + 2.6, y + 1.8, z + H + 0.02);
  // vines hanging down
  for (let i = 0; i < 10; i++) { const vx = x - H + 0.4 + i * 0.8; mesh(scene, new THREE.CylinderGeometry(0.04, 0.04, 1.6 + (i % 3) * 0.5, 4), moss, vx, top - 0.9, z - H - 0.05); }
}

// 9. Pirate Cove (Jungle Island beach)
function pirateCove(scene: THREE.Scene, collision: CollisionWorld) {
  const { x, z } = P.cove, y = gy(x, z);
  const wood = std(0x7a5030);
  // the open treasure chest full of gold
  const cx = x + 1.6, cy = gy(cx, z);
  mesh(scene, new THREE.BoxGeometry(1.2, 0.7, 0.8), wood, cx, cy + 0.35, z);
  const lid = mesh(scene, new THREE.BoxGeometry(1.2, 0.1, 0.8), wood, cx, cy + 0.9, z - 0.45); lid.rotation.x = -1.2;
  mesh(scene, new THREE.BoxGeometry(1.1, 0.12, 0.7), std(0xffcc33, 0.3, { metalness: 0.7 }), cx, cy + 0.72, z);
  collision.add({ kind: 'box', minX: cx - 0.6, maxX: cx + 0.6, minZ: z - 0.4, maxZ: z + 0.4, top: cy + 0.75 });
  // a pirate flag on a pole
  const fx = x - 2.5, fz = z - 2, fy = gy(fx, fz);
  mesh(scene, new THREE.CylinderGeometry(0.07, 0.07, 4, 6), wood, fx, fy + 2, fz);
  const flag = mesh(scene, new THREE.PlaneGeometry(1.3, 0.85), std(0x151515, 0.9, { side: THREE.DoubleSide }), fx + 0.68, fy + 3.5, fz);
  mesh(scene, new THREE.SphereGeometry(0.18, 8, 6), std(0xffffff), fx + 0.68, fy + 3.55, fz + 0.03).scale.z = 0.2;
  void flag;
  collision.add({ kind: 'cyl', x: fx, z: fz, r: 0.15, top: fy + 4 });
  // barrels, a rowboat and a campfire ring
  for (const [bx, bz] of [[3.5, -1.5], [4.2, -0.5], [3.6, 0.6]]) { const px = x + bx, pz = z + bz, py = gy(px, pz); mesh(scene, new THREE.CylinderGeometry(0.4, 0.4, 0.9, 10), wood, px, py + 0.45, pz); collision.add({ kind: 'cyl', x: px, z: pz, r: 0.4, top: py + 0.9 }); }
  const bx = x - 3.5, bz = z + 3, by = gy(bx, bz);
  const boat = mesh(scene, new THREE.SphereGeometry(1.2, 12, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), std(0x8a5a30, 0.8, { side: THREE.DoubleSide }), bx, by + 0.5, bz); boat.scale.set(1.6, 0.5, 0.7);
  for (let i = 0; i < 7; i++) { const a = (i / 7) * Math.PI * 2; mesh(scene, new THREE.DodecahedronGeometry(0.2), std(0x7a7a7a), x - 0.6 + Math.cos(a) * 0.6, y + 0.1, z + 2.2 + Math.sin(a) * 0.6); }
  mesh(scene, new THREE.ConeGeometry(0.35, 0.6, 6), glow(0xff7a2a, 0.9), x - 0.6, y + 0.3, z + 2.2);
}

// 10. Frog Pond (forest)
function frogPond(scene: THREE.Scene, collision: CollisionWorld) {
  const { x, z } = P.frogpond;
  const pad = std(0x4aa04a, 0.8), frogM = std(0x6ad04a, 0.7);
  const water = mesh(scene, new THREE.CircleGeometry(7.2, 32), new THREE.MeshStandardMaterial({ color: 0x3a8ab0, roughness: 0.15, transparent: true, opacity: 0.75 }), x, POND, z);
  water.rotation.x = -Math.PI / 2; water.castShadow = false;
  // a muddy, grassy bank all round the edge
  const bank = mesh(scene, new THREE.TorusGeometry(7.2, 0.45, 8, 40), std(0x5a6a3a, 0.95), x, POND, z); bank.rotation.x = Math.PI / 2; bank.scale.z = 0.7;
  const lily = (px: number, pz: number, r: number) => {
    const m = mesh(scene, new THREE.CylinderGeometry(r, r, 0.08, 18, 1, false, 0.3, Math.PI * 2 - 0.5), pad, px, POND + 0.06, pz); m.castShadow = false;
    collision.add({ kind: 'cyl', x: px, z: pz, r, top: POND + 0.12, bottom: POND - 0.6 });
  };
  // a path of pads from the shore to the big one in the middle
  lily(x + 5.6, z + 0.6, 0.9); lily(x + 3.8, z - 0.4, 0.9); lily(x + 2.0, z + 0.5, 0.9);
  lily(x - 3.4, z + 2.4, 0.9); lily(x - 1.6, z - 3.3, 0.8); lily(x + 0.6, z + 4.0, 0.8);
  lily(x, z, 1.6);
  // pink flower on the big pad
  for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; const p = mesh(scene, new THREE.SphereGeometry(0.2, 8, 6), std(0xff9ad8, 0.6), x + 0.8 + Math.cos(a) * 0.18, POND + 0.2, z + 0.6 + Math.sin(a) * 0.18); p.scale.y = 0.5; }
  // frogs sitting on rocks around the edge
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.8, fx = x + Math.cos(a) * 7.2, fz = z + Math.sin(a) * 7.2, fy = Math.max(gy(fx, fz), POND);
    mesh(scene, new THREE.DodecahedronGeometry(0.6), std(0x8a857c, 0.95), fx, fy + 0.2, fz);
    collision.add({ kind: 'cyl', x: fx, z: fz, r: 0.6, top: fy + 0.7 });
    const f = new THREE.Group(); f.position.set(fx, fy + 0.75, fz); f.rotation.y = -a - Math.PI / 2; scene.add(f);
    mesh(f, new THREE.SphereGeometry(0.25, 10, 8), frogM, 0, 0, 0).scale.set(1, 0.7, 1.2);
    for (const s of [-1, 1]) { mesh(f, new THREE.SphereGeometry(0.08, 8, 6), std(0xffffff), s * 0.12, 0.18, 0.15); mesh(f, new THREE.SphereGeometry(0.04, 6, 4), std(0x111111), s * 0.12, 0.2, 0.21); }
  }
  // cattails
  for (let i = 0; i < 12; i++) { const a = i * 0.53, cx = x + Math.cos(a) * 6.3, cz = z + Math.sin(a) * 6.3; mesh(scene, new THREE.CylinderGeometry(0.02, 0.02, 1.4, 4), std(0x5a8a3a), cx, gy(cx, cz) + 0.7, cz); mesh(scene, new THREE.CylinderGeometry(0.06, 0.06, 0.3, 6), std(0x6a4020), cx, gy(cx, cz) + 1.35, cz); }
}
