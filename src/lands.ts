// New lands you can WALK to: the Sunny Desert (over the hill past the Savanna), the Bamboo Garden
// (over the hill past the Swamp), the Frosty Bridge (village to Antarctica) and the Long Sea Bridge
// (Antarctica to Jungle Island) with Halfway Island in the middle.
import * as THREE from 'three';
import { terrainHeight, CollisionWorld, fbm, noise2, rng, smoothstep, DESERT_SPOTS, BAMBOO_SPOTS } from './terrain';
import { WORLD, DESERT, BAMBOO, BRIDGES, BRIDGE_HALF, HALFWAY } from './config';
import { TREASURES } from './valley';
import { groundDetailTexture, signTexture } from './textures';
import { palmGeometry } from './jungle';
import { foliageBlob } from './world';

const std = (color: number, rough = 0.85, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) => new THREE.MeshStandardMaterial({ color, roughness: rough, ...extra });
const glow = (color: number, i = 0.6) => new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: i, roughness: 0.4 });
const gy = (x: number, z: number) => terrainHeight(x, z);
const vc = () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });

function mesh(parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number) {
  const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; parent.add(m); return m;
}
function block(scene: THREE.Object3D, collision: CollisionWorld, mat: THREE.Material, minX: number, maxX: number, minZ: number, maxZ: number, bottom: number, top: number) {
  mesh(scene, new THREE.BoxGeometry(maxX - minX, top - bottom, maxZ - minZ), mat, (minX + maxX) / 2, (bottom + top) / 2, (minZ + maxZ) / 2);
  collision.add({ kind: 'box', minX, maxX, minZ, maxZ, top });
}
/** A big two-post entry arch with a name board. */
function arch(scene: THREE.Scene, collision: CollisionWorld, x: number, z: number, rotY: number, text: string, post: THREE.Material, width = 12) {
  const g = new THREE.Group(); g.position.set(x, gy(x, z), z); g.rotation.y = rotY; scene.add(g);
  for (const s of [-1, 1]) {
    mesh(g, new THREE.CylinderGeometry(0.3, 0.36, 5.6, 10), post, s * width / 2, 2.8, 0);
    const wx = x + Math.cos(rotY) * s * width / 2, wz = z - Math.sin(rotY) * s * width / 2;
    collision.add({ kind: 'cyl', x: wx, z: wz, r: 0.4, top: 100, tall: true });
  }
  mesh(g, new THREE.BoxGeometry(width + 1.4, 0.35, 0.35), post, 0, 5.4, 0);
  const tex = signTexture([text], 680, 184);
  for (const s of [0, Math.PI]) { // one face each side, so it never reads backwards
    const sign = mesh(g, new THREE.PlaneGeometry(5.2, 1.4), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8 }), 0, 4.5, s ? -0.02 : 0.02);
    sign.rotation.y = s; sign.castShadow = false;
  }
}
/** A ground mesh for a patch of land, coloured by `paint`. */
function ground(scene: THREE.Scene, x0: number, x1: number, z0: number, z1: number, step: number, paint: (x: number, z: number, h: number, c: THREE.Color) => void) {
  const geo = new THREE.PlaneGeometry(x1 - x0, z1 - z0, Math.round((x1 - x0) / step), Math.round((z1 - z0) / step));
  geo.rotateX(-Math.PI / 2); geo.translate((x0 + x1) / 2, 0, (z0 + z1) / 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const col = new Float32Array(pos.count * 3), c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i), h = terrainHeight(x, z);
    pos.setY(i, h);
    paint(x, z, h, c);
    c.multiplyScalar(0.93 + noise2(x * 0.3, z * 0.3) * 0.14);
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.computeVertexNormals();
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, pos.getX(i) / 4, pos.getZ(i) / 4);
  const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, map: groundDetailTexture(), roughness: 0.96 }));
  m.receiveShadow = true; scene.add(m);
}
function instanced(scene: THREE.Scene, geo: THREE.BufferGeometry, mat: THREE.Material, mats: THREE.Matrix4[], shadow = true) {
  if (!mats.length) return;
  const im = new THREE.InstancedMesh(geo, mat, mats.length);
  mats.forEach((m, i) => im.setMatrixAt(i, m));
  im.castShadow = shadow; im.receiveShadow = true; scene.add(im);
}
const place = (x: number, y: number, z: number, rotY = 0, s = 1) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rotY, 0)), new THREE.Vector3(s, s, s));
function tinted(g: THREE.BufferGeometry, color: number) {
  const n = g.index ? g.toNonIndexed() : g;
  for (const k of Object.keys(n.attributes)) if (!['position', 'normal'].includes(k)) n.deleteAttribute(k);
  const c = new THREE.Color(color), a = new Float32Array(n.attributes.position.count * 3);
  for (let i = 0; i < a.length; i += 3) { a[i] = c.r; a[i + 1] = c.g; a[i + 2] = c.b; }
  n.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return n;
}
function merge(parts: THREE.BufferGeometry[]) {
  const out = new THREE.BufferGeometry();
  const pos: number[] = [], nor: number[] = [], col: number[] = [];
  for (const p of parts) {
    pos.push(...(p.attributes.position.array as Float32Array)); nor.push(...(p.attributes.normal.array as Float32Array)); col.push(...(p.attributes.color.array as Float32Array));
  }
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return out;
}

// ---- heights of the treasure spots --------------------------------------------------
const D = DESERT_SPOTS, B = BAMBOO_SPOTS;
const OASIS_WATER = -0.35, KOI_WATER = -0.3;

TREASURES.push(
  { id: 'cactus', name: 'Golden Cactus Flower', emoji: '🌵', hint: 'On top of the tall red Mesa in the Sunny Desert (over the hill past the Savanna). Climb the steps!', x: D.mesa.x, z: D.mesa.z, y: () => D.mesa.h + 1.1, color: 0xffd23a },
  { id: 'blossom', name: 'Cherry Blossom', emoji: '🌸', hint: 'At the little red gate on top of the hill in the Bamboo Garden (over the hill past the Swamp).', x: B.hill.x, z: B.hill.z, y: () => gy(B.hill.x, B.hill.z) + 1.1, color: 0xff9ad0 },
  { id: 'seashell', name: 'Lucky Seashell', emoji: '🐚', hint: 'On the sand by the bench on Halfway Island, in the middle of the Long Sea Bridge to Jungle Island.', x: HALFWAY.x - 6, z: HALFWAY.z + 4, y: () => gy(HALFWAY.x - 6, HALFWAY.z + 4) + 1.1, color: 0xffb3a0 },
);

// ---- things that move ---------------------------------------------------------------
interface Mover { update(t: number, dt: number): void }
const movers: Mover[] = [];
export function updateLands(t: number, dt: number) { for (const m of movers) m.update(t, dt); }

/** A friendly panda the player can pet (see game.ts). */
export const PANDAS: { x: number; z: number; g: THREE.Group; arm: THREE.Object3D; hop: number }[] = [];

export function buildLands(scene: THREE.Scene, collision: CollisionWorld): THREE.MeshStandardMaterial[] {
  const lights: THREE.MeshStandardMaterial[] = [];
  buildDesert(scene, collision, lights);
  buildBamboo(scene, collision, lights);
  buildBridges(scene, collision, lights);
  return lights;
}

// =====================================================================================
// 🏜️ The Sunny Desert
// =====================================================================================
function buildDesert(scene: THREE.Scene, collision: CollisionWorld, lights: THREE.MeshStandardMaterial[]) {
  const sandA = new THREE.Color(0xf0d394), sandB = new THREE.Color(0xdcb46c), red = new THREE.Color(0xc4683a), redB = new THREE.Color(0xa8502c), grass = new THREE.Color(0x6aa83a), savanna = new THREE.Color(0xc9a85a);
  ground(scene, WORLD.maxX, DESERT.maxX + 10, DESERT.minZ - 10, DESERT.maxZ + 10, 1.2, (x, z, h, c) => {
    c.copy(sandA).lerp(sandB, fbm(x * 0.06, z * 0.06, 3) * 0.8 + Math.sin(x * 0.9 + z * 0.2) * 0.08);
    c.lerp(savanna, smoothstep(WORLD.maxX + 8, WORLD.maxX, x)); // blends into the savanna grass
    const dm = Math.hypot(x - D.mesa.x, z - D.mesa.z);
    if (dm < D.mesa.r + 2) { c.lerp(red, smoothstep(1.5, 2.5, h)); c.lerp(redB, (Math.sin(h * 3.2) * 0.5 + 0.5) * smoothstep(1.5, 2.5, h) * 0.6); }
    const dl = Math.hypot(x - D.oasis.x, z - D.oasis.z);
    c.lerp(grass, (1 - smoothstep(D.oasis.r - 1, D.oasis.r + 6, dl)) * 0.8);
  });
  const postMat = std(0x9a6a3a, 0.9);
  arch(scene, collision, DESERT.minX + 2, DESERT.passZ, Math.PI / 2, '🏜️ Sunny Desert', postMat, 11);

  // the oasis: a pond with palm trees and drinking camels
  const water = mesh(scene, new THREE.CircleGeometry(D.oasis.r - 1.5, 40), new THREE.MeshStandardMaterial({ color: 0x3aa8c8, roughness: 0.12, transparent: true, opacity: 0.8 }), D.oasis.x, OASIS_WATER, D.oasis.z);
  water.rotation.x = -Math.PI / 2; water.castShadow = false;
  const palms: THREE.Matrix4[] = [];
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + 0.3, r = D.oasis.r + 1.5 + (i % 3);
    const px = D.oasis.x + Math.cos(a) * r, pz = D.oasis.z + Math.sin(a) * r;
    if (Math.abs(pz - DESERT.passZ) < 3 && px < D.oasis.x) continue; // keep the path clear
    palms.push(place(px, gy(px, pz) - 0.1, pz, a * 3, 0.9 + (i % 4) * 0.12));
    collision.add({ kind: 'cyl', x: px, z: pz, r: 0.3, top: 100, tall: true });
  }
  instanced(scene, palmGeometry(), vc(), palms);
  // camels
  const camelMat = std(0xc89a5a, 0.9), dark = std(0x3a2a1a, 0.7);
  for (const [cx, cz, ry] of [[D.oasis.x + 15, D.oasis.z - 4, Math.PI / 2 + 0.3], [D.oasis.x - 3, D.oasis.z + 15, Math.PI], [D.oasis.x + 8, D.oasis.z + 12, 2.5]] as [number, number, number][]) {
    const g = new THREE.Group(); g.position.set(cx, gy(cx, cz), cz); g.rotation.y = ry; scene.add(g);
    mesh(g, new THREE.SphereGeometry(0.9, 14, 10), camelMat, 0, 1.9, 0).scale.set(0.8, 0.7, 1.4);
    mesh(g, new THREE.SphereGeometry(0.55, 12, 8), camelMat, 0, 2.5, -0.1).scale.set(0.9, 0.9, 1.1); // the hump
    for (const [lx, lz] of [[-0.4, -0.8], [0.4, -0.8], [-0.4, 0.8], [0.4, 0.8]]) mesh(g, new THREE.CylinderGeometry(0.12, 0.1, 1.6, 6), camelMat, lx, 0.8, lz);
    const neck = new THREE.Group(); neck.position.set(0, 2.1, 1.1); g.add(neck);
    mesh(neck, new THREE.CylinderGeometry(0.16, 0.22, 1.2, 8), camelMat, 0, 0.45, 0.25).rotation.x = 0.5;
    const head = mesh(neck, new THREE.SphereGeometry(0.28, 10, 8), camelMat, 0, 1.0, 0.6); head.scale.set(0.8, 0.8, 1.4);
    for (const s of [-1, 1]) mesh(neck, new THREE.SphereGeometry(0.05, 6, 4), dark, s * 0.17, 1.12, 0.75);
    collision.add({ kind: 'cyl', x: cx, z: cz, r: 1.0, top: 2.6 + gy(cx, cz) });
    const ph = cx * 0.1;
    movers.push({ update: (t) => { neck.rotation.x = 0.35 + Math.max(0, Math.sin(t * 0.6 + ph)) * 0.8; } }); // dipping down to drink
  }

  // cacti scattered about (the tall kind with arms)
  const cactusParts: THREE.BufferGeometry[] = [];
  const trunk = new THREE.CylinderGeometry(0.32, 0.36, 3.6, 8); trunk.translate(0, 1.8, 0); cactusParts.push(tinted(trunk, 0x4f8a3a));
  const top = new THREE.SphereGeometry(0.32, 8, 6); top.translate(0, 3.6, 0); cactusParts.push(tinted(top, 0x4f8a3a));
  for (const s of [-1, 1]) {
    const arm = new THREE.CylinderGeometry(0.2, 0.22, 0.9, 8); arm.rotateZ(Math.PI / 2); arm.translate(s * 0.7, 1.6 + (s > 0 ? 0.5 : 0), 0); cactusParts.push(tinted(arm, 0x4a8236));
    const up = new THREE.CylinderGeometry(0.2, 0.2, 1.2, 8); up.translate(s * 1.1, 2.15 + (s > 0 ? 0.5 : 0), 0); cactusParts.push(tinted(up, 0x4f8a3a));
    const tip = new THREE.SphereGeometry(0.2, 8, 6); tip.translate(s * 1.1, 2.75 + (s > 0 ? 0.5 : 0), 0); cactusParts.push(tinted(tip, 0x4f8a3a));
  }
  const flower = new THREE.SphereGeometry(0.16, 8, 6); flower.translate(0, 3.92, 0); cactusParts.push(tinted(flower, 0xff6a9a));
  const cacti: THREE.Matrix4[] = [];
  const r = rng(777);
  for (let i = 0; i < 400 && cacti.length < 34; i++) {
    const x = DESERT.minX + 6 + r() * (DESERT.maxX - DESERT.minX - 12), z = DESERT.minZ + 6 + r() * (DESERT.maxZ - DESERT.minZ - 12);
    if (nearDesertThing(x, z, 5)) continue;
    if (cacti.some((m) => { const p = new THREE.Vector3().setFromMatrixPosition(m); return Math.hypot(p.x - x, p.z - z) < 7; })) continue;
    cacti.push(place(x, gy(x, z) - 0.1, z, r() * 6.28, 0.8 + r() * 0.6));
    collision.add({ kind: 'cyl', x, z, r: 0.45, top: 100, tall: true });
  }
  instanced(scene, merge(cactusParts), vc(), cacti);
  // round rocks
  const rocks: THREE.Matrix4[] = [];
  for (let i = 0; i < 300 && rocks.length < 22; i++) {
    const x = DESERT.minX + 4 + r() * (DESERT.maxX - DESERT.minX - 8), z = DESERT.minZ + 4 + r() * (DESERT.maxZ - DESERT.minZ - 8);
    if (nearDesertThing(x, z, 4)) continue;
    const s = 0.5 + r() * 0.9;
    rocks.push(place(x, gy(x, z), z, r() * 6, s));
    collision.add({ kind: 'cyl', x, z, r: s * 0.9, top: gy(x, z) + s * 0.8 });
  }
  instanced(scene, new THREE.DodecahedronGeometry(1, 0), std(0xb8704a, 0.95), rocks);

  // the red rock arch (walk underneath!)
  {
    const { x, z } = D.arch, y = gy(x, z), rock = std(0xc0643a, 0.95);
    for (const s of [-1, 1]) {
      const m = mesh(scene, new THREE.CylinderGeometry(1.2, 1.7, 6.5, 9), rock, x + s * 5, y + 3.0, z); m.rotation.z = -s * 0.12;
      collision.add({ kind: 'cyl', x: x + s * 5, z, r: 1.6, top: 100, tall: true });
    }
    const topArc = mesh(scene, new THREE.TorusGeometry(5, 1.1, 10, 24, Math.PI), rock, x, y + 6.0, z); topArc.scale.set(1, 0.45, 1);
    const sign = mesh(scene, new THREE.PlaneGeometry(2.8, 0.9), new THREE.MeshStandardMaterial({ map: signTexture(['🌉 Rock Arch'], 512, 164), roughness: 0.8, side: THREE.DoubleSide }), x, y + 1.6, z + 4.5);
    sign.castShadow = false;
  }

  // the Mesa with steps up the side and a flag on top
  {
    const M = D.mesa, stepMat = std(0xb8603a, 0.95);
    const topX = M.x - (M.r - 0.6), base = Math.min(gy(topX - 16, M.z), gy(topX - 8, M.z));
    stairs(scene, collision, stepMat, base, M.h - base, topX, M.z, -1, 0, 2.6);
    mesh(scene, new THREE.CylinderGeometry(0.06, 0.06, 3.4, 6), std(0xdddddd, 0.5), M.x + 3, M.h + 1.7, M.z + 3);
    const flag = mesh(scene, new THREE.PlaneGeometry(1.4, 0.8), std(0xff5a3a, 0.7, { side: THREE.DoubleSide }), M.x + 3.7, M.h + 3.0, M.z + 3);
    movers.push({ update: (t) => { flag.rotation.y = Math.sin(t * 3) * 0.3; } });
  }

  // the giant sandcastle (climb the steps onto the walls, jump up onto the towers)
  {
    const { x, z } = D.pyramids, y = 0.8, sand = std(0xe6c27a, 0.95), wallTop = y + 3, half = 7, th = 1.4;
    // walls (with a gate in the west wall)
    block(scene, collision, sand, x - half, x + half, z + half - th, z + half, y - 1, wallTop);
    block(scene, collision, sand, x - half, x + half, z - half, z - half + th, y - 1, wallTop);
    block(scene, collision, sand, x + half - th, x + half, z - half + th, z + half - th, y - 1, wallTop);
    block(scene, collision, sand, x - half, x - half + th, z - half + th, z - 1.8, y - 1, wallTop);
    block(scene, collision, sand, x - half, x - half + th, z + 1.8, z + half - th, y - 1, wallTop);
    // battlements
    for (let i = -half + 0.5; i <= half - 0.5; i += 1.4) for (const [bx, bz] of [[x + i, z + half - 0.4], [x + i, z - half + 0.4], [x + half - 0.4, z + i]] as [number, number][]) mesh(scene, new THREE.BoxGeometry(0.6, 0.5, 0.6), sand, bx, wallTop + 0.25, bz).castShadow = false;
    // corner towers
    for (const [tx, tz] of [[x - half, z - half], [x + half, z - half], [x - half, z + half], [x + half, z + half]] as [number, number][]) {
      mesh(scene, new THREE.CylinderGeometry(1.6, 1.8, wallTop + 1.2 - y + 1, 12), sand, tx, (y - 1 + wallTop + 1.2) / 2, tz);
      collision.add({ kind: 'cyl', x: tx, z: tz, r: 1.7, top: wallTop + 1.2 });
      mesh(scene, new THREE.ConeGeometry(1.7, 1.6, 12), std(0xd89a5a, 0.9), tx, wallTop + 2.0, tz).castShadow = false;
      // you stand on the cone base rim (the collider), the cone sits a little higher; keep it small and pointy
      const f = mesh(scene, new THREE.PlaneGeometry(0.8, 0.5), std([0xff5a8a, 0x5ab0ff, 0xffd23a, 0x6ad04a][Math.abs(Math.round(tx + tz)) % 4], 0.7, { side: THREE.DoubleSide }), tx + 0.4, wallTop + 3.3, tz);
      mesh(scene, new THREE.CylinderGeometry(0.03, 0.03, 1, 4), std(0xffffff), tx, wallTop + 3.1, tz);
      movers.push({ update: (t) => { f.rotation.y = Math.sin(t * 3 + tx) * 0.4; } });
    }
    // steps inside up onto the north wall
    stairs(scene, collision, sand, y, wallTop - y, x + 2, z + half - th, 0, -1, 2.2);
    const sign = mesh(scene, new THREE.PlaneGeometry(2.8, 0.9), new THREE.MeshStandardMaterial({ map: signTexture(['🏰 Giant Sandcastle'], 512, 164), roughness: 0.8, side: THREE.DoubleSide }), x - half - 0.2, wallTop - 0.6, z - 3.6);
    sign.rotation.y = -Math.PI / 2; sign.castShadow = false;
  }

  // a sign on the big dune
  {
    const { x, z } = D.dune;
    landSign(scene, collision, x + 12, z - 6, ['🏄 Giant Sand Dune', 'Run up, then slide down!']);
  }

  // tumbleweeds rolling across the sand
  const twGeo = new THREE.IcosahedronGeometry(0.6, 1), twMat = std(0xa8844a, 1, { wireframe: true });
  for (let i = 0; i < 4; i++) {
    const m = mesh(scene, twGeo, twMat, 0, 0, 0); m.castShadow = false;
    const z0 = DESERT.minZ + 15 + i * 26, sp = 2.4 + i * 0.5, len = DESERT.maxX - DESERT.minX - 10;
    movers.push({ update: (t) => {
      const u = ((t * sp + i * 37) % len);
      const x = DESERT.maxX - 5 - u, z = z0 + Math.sin(t * 0.7 + i) * 3;
      m.position.set(x, gy(x, z) + 0.6 + Math.abs(Math.sin(t * 4 + i)) * 0.4, z);
      m.rotation.z = t * sp * 1.6;
    } });
  }
  // little lanterns along the path (glow at night)
  const lamp = glow(0xffc86a, 0.2); lights.push(lamp);
  for (let x = DESERT.minX + 8; x < D.oasis.x - 10; x += 12) {
    const z = DESERT.passZ + 3.5;
    mesh(scene, new THREE.CylinderGeometry(0.06, 0.08, 1.6, 6), postMat, x, gy(x, z) + 0.8, z);
    mesh(scene, new THREE.SphereGeometry(0.2, 10, 8), lamp, x, gy(x, z) + 1.7, z).castShadow = false;
  }
}
function nearDesertThing(x: number, z: number, m: number) {
  if (Math.abs(z - DESERT.passZ) < 4 && x < D.oasis.x) return true; // the path
  if (Math.hypot(x - D.oasis.x, z - D.oasis.z) < D.oasis.r + 6 + m) return true;
  if (Math.hypot(x - D.mesa.x, z - D.mesa.z) < D.mesa.r + 2 + m) return true;
  if (Math.abs(z - D.mesa.z) < 3 + m && x > D.mesa.x - D.mesa.r - 18 && x < D.mesa.x) return true; // the mesa steps
  if (Math.hypot(x - D.arch.x, z - D.arch.z) < 8 + m) return true;
  if (Math.hypot(x - D.pyramids.x, z - D.pyramids.z) < 11 + m) return true;
  if (Math.hypot(x - D.dune.x - 12, z - D.dune.z + 6) < 2 + m) return true;
  return false;
}

/** Straight stairs (rise 0.3, run 0.7 so every animal can walk up). */
function stairs(scene: THREE.Scene, collision: CollisionWorld, mat: THREE.Material, base: number, height: number, topX: number, topZ: number, dirX: number, dirZ: number, width: number) {
  const n = Math.round(height / 0.3), run = 0.7;
  for (let i = 0; i < n; i++) {
    const h = height - i * 0.3, d0 = i * run, d1 = (i + 1) * run;
    const ax = topX + dirX * d0, az = topZ + dirZ * d0, bx = topX + dirX * d1, bz = topZ + dirZ * d1;
    const minX = dirX ? Math.min(ax, bx) : topX - width / 2, maxX = dirX ? Math.max(ax, bx) : topX + width / 2;
    const minZ = dirZ ? Math.min(az, bz) : topZ - width / 2, maxZ = dirZ ? Math.max(az, bz) : topZ + width / 2;
    block(scene, collision, mat, minX, maxX, minZ, maxZ, base - 0.5, base + h);
  }
}
function landSign(scene: THREE.Scene, collision: CollisionWorld, x: number, z: number, lines: string[], face = 0) {
  const y = gy(x, z), g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = face; scene.add(g);
  mesh(g, new THREE.CylinderGeometry(0.08, 0.1, 2, 6), std(0x6b4a2e, 1), 0, 1, 0);
  const tex = signTexture(lines, 512, lines.length > 1 ? 220 : 140);
  for (const s of [0, Math.PI]) {
    const b = mesh(g, new THREE.PlaneGeometry(2.6, lines.length > 1 ? 1.1 : 0.7), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8 }), 0, 2.1, s ? -0.01 : 0.01);
    b.rotation.y = s; b.castShadow = false;
  }
  collision.add({ kind: 'cyl', x, z, r: 0.25, top: 100, tall: true });
}

// =====================================================================================
// 🎋 The Bamboo Garden
// =====================================================================================
function buildBamboo(scene: THREE.Scene, collision: CollisionWorld, lights: THREE.MeshStandardMaterial[]) {
  const gA = new THREE.Color(0x7ab84a), gB = new THREE.Color(0x5a9a3a), moss = new THREE.Color(0x4a8a4a), stone = new THREE.Color(0xb8b0a0), swamp = new THREE.Color(0x56603a), pink = new THREE.Color(0xf0a8c8);
  ground(scene, BAMBOO.minX - 10, WORLD.minX, BAMBOO.minZ - 10, BAMBOO.maxZ + 10, 1.2, (x, z, h, c) => {
    c.copy(gA).lerp(gB, fbm(x * 0.07, z * 0.07, 3)).lerp(moss, smoothstep(0.62, 0.75, fbm(x * 0.04 - 3, z * 0.04)) * 0.6);
    c.lerp(swamp, smoothstep(WORLD.minX - 8, WORLD.minX, x));
    // petals under the cherry trees
    for (const t of CHERRY) if (Math.hypot(x - t[0], z - t[1]) < 4) c.lerp(pink, 0.35 * (1 - Math.hypot(x - t[0], z - t[1]) / 4));
    // stone path
    const pz = BAMBOO.passZ + Math.sin(x * 0.08) * 2;
    if (x > B.pond.x + B.pond.r + 2 && Math.abs(z - pz) < 1.6) c.lerp(stone, 0.75);
    if (h < 0.2) c.lerp(new THREE.Color(0x5a6a4a), smoothstep(0.2, -0.6, h));
  });
  const red = std(0xd23a2a, 0.6), wood = std(0x6a4a2a, 0.9);
  arch(scene, collision, BAMBOO.maxX - 2, BAMBOO.passZ, -Math.PI / 2, '🎋 Bamboo Garden', red, 11);

  // the koi pond with a red arched bridge and fish
  {
    const water = mesh(scene, new THREE.CircleGeometry(B.pond.r - 0.5, 40), new THREE.MeshStandardMaterial({ color: 0x4aa0a8, roughness: 0.1, transparent: true, opacity: 0.78 }), B.pond.x, KOI_WATER, B.pond.z);
    water.rotation.x = -Math.PI / 2; water.castShadow = false;
    const koiMat = [std(0xff7a2a, 0.5), std(0xffffff, 0.5), std(0xffc23a, 0.5)];
    for (let i = 0; i < 7; i++) {
      const k = new THREE.Group(); scene.add(k);
      mesh(k, new THREE.SphereGeometry(0.28, 10, 8), koiMat[i % 3], 0, 0, 0).scale.set(0.6, 0.5, 1.5);
      const tail = mesh(k, new THREE.ConeGeometry(0.2, 0.4, 6), koiMat[(i + 1) % 3], 0, 0, -0.5); tail.rotation.x = -Math.PI / 2;
      const rr = 3 + (i % 4) * 2, sp = (0.35 + i * 0.05) * (i % 2 ? 1 : -1), ph = i * 0.9;
      movers.push({ update: (t) => {
        const a = t * sp + ph;
        k.position.set(B.pond.x + Math.cos(a) * rr, KOI_WATER - 0.15, B.pond.z + Math.sin(a) * rr);
        k.rotation.y = -a + (sp > 0 ? Math.PI : 0); tail.rotation.y = Math.sin(t * 8 + i) * 0.4;
      } });
    }
    // the arched bridge, east-west across the middle
    const x0 = B.pond.x - B.pond.r - 2, x1 = B.pond.x + B.pond.r + 2, z = B.pond.z, w = 1.4, seg = 0.7;
    const ends = Math.max(gy(x0, z), gy(x1, z));
    for (let x = x0; x < x1 - 0.01; x += seg) {
      const t = (x + seg / 2 - x0) / (x1 - x0), top = ends + 0.05 + Math.sin(Math.PI * t) * 1.6;
      mesh(scene, new THREE.BoxGeometry(seg + 0.02, 0.18, w * 2), wood, x + seg / 2, top - 0.09, z).castShadow = false;
      collision.add({ kind: 'box', minX: x, maxX: x + seg, minZ: z - w, maxZ: z + w, top, bottom: top - 0.5 });
      if (Math.round((x - x0) / seg) % 3 === 0) for (const s of [-1, 1]) mesh(scene, new THREE.CylinderGeometry(0.07, 0.07, 0.9, 6), red, x + seg / 2, top + 0.45, z + s * (w - 0.05));
    }
    // red handrails following the arch
    for (const s of [-1, 1]) {
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 24; i++) { const t = i / 24; pts.push(new THREE.Vector3(x0 + t * (x1 - x0), ends + 0.95 + Math.sin(Math.PI * t) * 1.6, z + s * (w - 0.05))); }
      mesh(scene, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.06, 6), red, 0, 0, 0);
    }
    // stepping stones across the south side
    for (let i = 0; i < 7; i++) {
      const sx = B.pond.x - 7 + i * 2.3, sz = B.pond.z + 6.5 + Math.sin(i * 1.3) * 0.8;
      const st = mesh(scene, new THREE.CylinderGeometry(0.75, 0.85, 0.6, 10), std(0x9a968c, 0.95), sx, KOI_WATER, sz); st.castShadow = false;
      collision.add({ kind: 'cyl', x: sx, z: sz, r: 0.75, top: KOI_WATER + 0.3, bottom: KOI_WATER - 1 });
    }
  }

  // bamboo groves
  const stalkParts: THREE.BufferGeometry[] = [];
  for (let s = 0; s < 6; s++) {
    const c = new THREE.CylinderGeometry(0.09, 0.1, 1.4, 6); c.translate(0, s * 1.45 + 0.7, 0); stalkParts.push(tinted(c, s % 2 ? 0x7ab83a : 0x6aa832));
    const ring = new THREE.CylinderGeometry(0.11, 0.11, 0.06, 6); ring.translate(0, s * 1.45 + 1.42, 0); stalkParts.push(tinted(ring, 0x4a7a22));
  }
  for (let k = 0; k < 5; k++) { const leaf = new THREE.ConeGeometry(0.18, 1.0, 4); leaf.rotateZ(1.2); leaf.translate(0.45, 0, 0); leaf.rotateY(k * 1.3); leaf.translate(0, 5 + k * 0.7, 0); stalkParts.push(tinted(leaf, 0x5aa83a)); }
  const stalks: THREE.Matrix4[] = [];
  const r = rng(909);
  const groves: [number, number][] = [];
  for (let i = 0; i < 500 && groves.length < 16; i++) {
    const x = BAMBOO.minX + 6 + r() * (BAMBOO.maxX - BAMBOO.minX - 12), z = BAMBOO.minZ + 6 + r() * (BAMBOO.maxZ - BAMBOO.minZ - 12);
    if (nearBambooThing(x, z, 4) || groves.some((g) => Math.hypot(g[0] - x, g[1] - z) < 13)) continue;
    groves.push([x, z]);
  }
  // and a wall of bamboo along the edges
  for (let x = BAMBOO.minX + 3; x < BAMBOO.maxX - 4; x += 9) { groves.push([x, BAMBOO.minZ + 3]); groves.push([x, BAMBOO.maxZ - 3]); }
  for (let z = BAMBOO.minZ + 12; z < BAMBOO.maxZ - 8; z += 9) groves.push([BAMBOO.minX + 3, z]);
  for (const [gx, gz] of groves) {
    for (let k = 0; k < 9; k++) {
      const a = r() * 6.28, d = r() * 2.2, x = gx + Math.cos(a) * d, z = gz + Math.sin(a) * d;
      const m = place(x, gy(x, z) - 0.1, z, r() * 6, 0.8 + r() * 0.5);
      m.multiply(new THREE.Matrix4().makeRotationZ((r() - 0.5) * 0.12));
      stalks.push(m);
    }
    collision.add({ kind: 'cyl', x: gx, z: gz, r: 2.4, top: 100, tall: true });
  }
  instanced(scene, merge(stalkParts), vc(), stalks);

  // cherry blossom trees
  const blossom = foliageBlob(5, 1.8, 0xe888b8, 0xffc8e0, 31), trunkG = new THREE.CylinderGeometry(0.22, 0.34, 3, 7); trunkG.translate(0, 1.5, 0);
  const ct: THREE.Matrix4[] = [], cb: THREE.Matrix4[] = [];
  for (const [x, z] of CHERRY) {
    const y = gy(x, z) - 0.1;
    ct.push(place(x, y, z)); cb.push(place(x, y + 3.6, z, x));
    collision.add({ kind: 'cyl', x, z, r: 0.4, top: 100, tall: true });
  }
  instanced(scene, trunkG, std(0x5a3a2a, 1), ct);
  instanced(scene, blossom, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }), cb);
  // petals drifting down
  {
    const n = 160, g = new THREE.BufferGeometry(), p = new Float32Array(n * 3), seeds: number[] = [];
    for (let i = 0; i < n; i++) { const t = CHERRY[i % CHERRY.length]; seeds.push(t[0], t[1], r() * 6, r()); }
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    const pts = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffb8d8, size: 0.18 })); pts.frustumCulled = false; scene.add(pts);
    movers.push({ update: (t) => {
      for (let i = 0; i < n; i++) {
        const cx = seeds[i * 4], cz = seeds[i * 4 + 1], ph = seeds[i * 4 + 2], q = seeds[i * 4 + 3];
        const life = (t * 0.25 + q) % 1;
        p[i * 3] = cx + Math.cos(ph) * 2.5 + Math.sin(t + ph) * 0.8 + life * 1.5;
        p[i * 3 + 2] = cz + Math.sin(ph) * 2.5;
        p[i * 3 + 1] = gy(cx, cz) + 4.5 - life * 4.4;
      }
      g.attributes.position.needsUpdate = true;
    } });
  }

  // pandas munching bamboo
  {
    const white = std(0xf6f4ee, 0.8), black = std(0x222222, 0.8), stick = std(0x7ab83a, 0.7);
    const spots: [number, number, number][] = [[B.pandas.x - 3, B.pandas.z - 2, 0.6], [B.pandas.x + 3, B.pandas.z + 1, -0.9], [B.pandas.x, B.pandas.z + 4, 2.8], [B.pandas.x - 5, B.pandas.z + 4, 1.9]];
    spots.forEach(([px, pz, ry], i) => {
      const g = new THREE.Group(); g.position.set(px, gy(px, pz), pz); g.rotation.y = ry; scene.add(g);
      const baby = i === 3, s = baby ? 0.6 : 1; g.scale.setScalar(s);
      mesh(g, new THREE.SphereGeometry(0.85, 16, 12), white, 0, 0.85, 0).scale.set(1, 1.05, 0.95);
      const head = new THREE.Group(); head.position.set(0, 1.95, 0.15); g.add(head);
      mesh(head, new THREE.SphereGeometry(0.55, 16, 12), white, 0, 0, 0);
      for (const sx of [-1, 1]) {
        mesh(head, new THREE.SphereGeometry(0.18, 10, 8), black, sx * 0.38, 0.42, 0);
        mesh(head, new THREE.SphereGeometry(0.13, 10, 8), black, sx * 0.2, 0.08, 0.46).scale.set(1, 1.3, 0.6);
        mesh(head, new THREE.SphereGeometry(0.04, 6, 4), white, sx * 0.2, 0.1, 0.53);
        mesh(g, new THREE.SphereGeometry(0.32, 10, 8), black, sx * 0.5, 0.3, 0.55).scale.set(1, 0.8, 1.3); // feet
      }
      mesh(head, new THREE.SphereGeometry(0.08, 8, 6), black, 0, -0.08, 0.53);
      mesh(g, new THREE.SphereGeometry(0.3, 10, 8), black, -0.62, 1.15, 0.25).scale.set(0.8, 1.2, 0.8); // the other arm, resting
      const arm = new THREE.Group(); arm.position.set(0.55, 1.35, 0.35); g.add(arm);
      mesh(arm, new THREE.CylinderGeometry(0.16, 0.18, 0.7, 8), black, 0, -0.1, 0.25).rotation.x = 1.2;
      const bam = mesh(arm, new THREE.CylinderGeometry(0.05, 0.05, 1.3, 6), stick, -0.2, 0.25, 0.55); bam.rotation.z = 0.4;
      collision.add({ kind: 'cyl', x: px, z: pz, r: 0.9 * s, top: gy(px, pz) + 1.6 * s });
      const ph = i * 1.7;
      const P = { x: px, z: pz, g, arm, hop: 0 };
      PANDAS.push(P);
      movers.push({ update: (t, dt) => {
        arm.rotation.x = -0.2 - Math.max(0, Math.sin(t * 1.4 + ph)) * 0.7;
        head.rotation.x = Math.sin(t * 2.8 + ph) * 0.06;
        if (P.hop > 0) { P.hop = Math.max(0, P.hop - dt); g.position.y = gy(px, pz) + Math.abs(Math.sin(P.hop * 9)) * 0.5; g.rotation.y = ry + (1 - P.hop) * 6.28; }
      } });
    });
    landSign(scene, collision, B.pandas.x + 7, B.pandas.z - 6, ['🐼 Panda Picnic', 'Be gentle! Press A to pet'], -0.6);
  }

  // the tea house (sit on the deck, lanterns glow at night)
  {
    const { x, z } = B.teahouse, y = gy(x, z), deck = y + 0.6, lamp = glow(0xff7a4a, 0.25); lights.push(lamp);
    block(scene, collision, wood, x - 4, x + 4, z - 4, z + 4, y - 0.5, deck);
    stairs(scene, collision, wood, y, 0.6, x + 4, z, 1, 0, 2.4);
    for (const [px, pz] of [[-3.6, -3.6], [3.6, -3.6], [-3.6, 3.6], [3.6, 3.6]]) {
      mesh(scene, new THREE.CylinderGeometry(0.15, 0.15, 3.2, 8), red, x + px, deck + 1.6, z + pz);
      collision.add({ kind: 'cyl', x: x + px, z: z + pz, r: 0.2, top: 100, tall: true });
    }
    const roof1 = mesh(scene, new THREE.ConeGeometry(6.4, 1.6, 4), std(0x3a4a5a, 0.7), x, deck + 4.0, z); roof1.rotation.y = Math.PI / 4;
    const roof2 = mesh(scene, new THREE.ConeGeometry(3.6, 1.4, 4), std(0x3a4a5a, 0.7), x, deck + 5.1, z); roof2.rotation.y = Math.PI / 4;
    mesh(scene, new THREE.SphereGeometry(0.25, 10, 8), std(0xd8b040, 0.4, { metalness: 0.5 }), x, deck + 5.9, z);
    mesh(scene, new THREE.CylinderGeometry(1.1, 1.1, 0.12, 16), wood, x, deck + 0.55, z);
    mesh(scene, new THREE.CylinderGeometry(0.15, 0.15, 0.5, 8), wood, x, deck + 0.27, z);
    mesh(scene, new THREE.SphereGeometry(0.22, 10, 8), std(0x5a8a9a, 0.4), x + 0.2, deck + 0.78, z);
    for (const [px, pz] of [[-3.6, -3.6], [3.6, -3.6], [-3.6, 3.6], [3.6, 3.6]]) {
      mesh(scene, new THREE.CylinderGeometry(0.01, 0.01, 0.4, 4), std(0x222222), x + px * 1.1, deck + 3.0, z + pz * 1.1);
      const l = mesh(scene, new THREE.SphereGeometry(0.28, 10, 8), lamp, x + px * 1.1, deck + 2.65, z + pz * 1.1); l.scale.y = 1.3; l.castShadow = false;
    }
    landSign(scene, collision, x + 7, z - 4, ['🍵 Tea House'], -Math.PI / 2);
  }

  // the hill with a red gate and stone lanterns (the treasure is here)
  {
    const { x, z } = B.hill, y = gy(x, z);
    for (const s of [-1, 1]) mesh(scene, new THREE.CylinderGeometry(0.2, 0.24, 3.6, 10), red, x + s * 1.7, y + 1.8, z + 2.4);
    mesh(scene, new THREE.BoxGeometry(4.8, 0.3, 0.4), red, x, y + 3.5, z + 2.4);
    mesh(scene, new THREE.BoxGeometry(4.0, 0.22, 0.3), red, x, y + 2.9, z + 2.4);
    for (const s of [-1, 1]) collision.add({ kind: 'cyl', x: x + s * 1.7, z: z + 2.4, r: 0.25, top: 100, tall: true });
    const lamp = glow(0xffd27a, 0.2); lights.push(lamp);
    for (const s of [-1, 1]) {
      const lx = x + s * 2.8, lz = z - 1.5, ly = gy(lx, lz);
      mesh(scene, new THREE.CylinderGeometry(0.22, 0.3, 0.9, 6), std(0xa8a49a, 0.95), lx, ly + 0.45, lz);
      mesh(scene, new THREE.BoxGeometry(0.5, 0.4, 0.5), lamp, lx, ly + 1.1, lz).castShadow = false;
      mesh(scene, new THREE.ConeGeometry(0.55, 0.4, 4), std(0xa8a49a, 0.95), lx, ly + 1.5, lz).rotation.y = Math.PI / 4;
      collision.add({ kind: 'cyl', x: lx, z: lz, r: 0.35, top: ly + 1.7 });
    }
  }
  // stone lanterns along the path
  const lamp = glow(0xffd27a, 0.2); lights.push(lamp);
  for (let x = BAMBOO.maxX - 8; x > B.pond.x + B.pond.r + 6; x -= 11) {
    const z = BAMBOO.passZ + Math.sin(x * 0.08) * 2 - 3, ly = gy(x, z);
    mesh(scene, new THREE.CylinderGeometry(0.18, 0.25, 0.8, 6), std(0xa8a49a, 0.95), x, ly + 0.4, z);
    mesh(scene, new THREE.BoxGeometry(0.42, 0.34, 0.42), lamp, x, ly + 0.97, z).castShadow = false;
    mesh(scene, new THREE.ConeGeometry(0.45, 0.35, 4), std(0xa8a49a, 0.95), x, ly + 1.3, z).rotation.y = Math.PI / 4;
    collision.add({ kind: 'cyl', x, z, r: 0.3, top: ly + 1.5 });
  }
}
const CHERRY: [number, number][] = [
  [-262, 4], [-268, -24], [-282, 10], [-306, 4], [-312, -30], [-284, -36], [-300, 44], [-338, 10], [-262, 40], [-336, 34], [-306, -54], [-276, -52],
];
function nearBambooThing(x: number, z: number, m: number) {
  if (Math.abs(z - BAMBOO.passZ) < 5 && x > B.pond.x) return true; // the path
  if (Math.hypot(x - B.pond.x, z - B.pond.z) < B.pond.r + 5 + m) return true;
  for (const s of [B.teahouse, B.pandas]) if (Math.hypot(x - s.x, z - s.z) < s.r + m) return true;
  if (Math.hypot(x - B.hill.x, z - B.hill.z) < 6 + m) return true;
  for (const t of CHERRY) if (Math.hypot(x - t[0], z - t[1]) < 3 + m) return true;
  return false;
}

// =====================================================================================
// 🌉 The bridges, and Halfway Island
// =====================================================================================
/** Height of a bridge's walkway at z: flat in the middle, sloping down to the ground at each end. */
export function bridgeTop(b: typeof BRIDGES[number], z: number) {
  const g0 = gy(b.x, b.z0 + 0.5), g1 = gy(b.x, b.z1 - 0.5);
  const a = smoothstep(b.z0, b.z0 + 9, z), c = smoothstep(b.z1, b.z1 - 9, z);
  return Math.min(b.h * a + (g0 + 0.08) * (1 - a), b.h * c + (g1 + 0.08) * (1 - c));
}
function buildBridges(scene: THREE.Scene, collision: CollisionWorld, lights: THREE.MeshStandardMaterial[]) {
  const lamp = glow(0xffe6a0, 0.2); lights.push(lamp);
  BRIDGES.forEach((b, bi) => {
    const icy = bi === 0;
    const plankGeo = new THREE.BoxGeometry(BRIDGE_HALF * 2 + 0.5, 0.14, 0.5);
    const planks: THREE.Matrix4[] = [], posts: THREE.Matrix4[] = [], legs: THREE.Matrix4[] = [], rails: THREE.Matrix4[] = [];
    const seg = 1;
    for (let z = b.z0; z < b.z1; z += seg) {
      const top = bridgeTop(b, z + seg / 2);
      collision.add({ kind: 'box', minX: b.x - BRIDGE_HALF - 0.3, maxX: b.x + BRIDGE_HALF + 0.3, minZ: z, maxZ: z + seg, top });
    }
    for (let z = b.z0 + 0.3; z < b.z1; z += 0.56) {
      const y = bridgeTop(b, z) - 0.07;
      planks.push(new THREE.Matrix4().compose(new THREE.Vector3(b.x + Math.sin(z * 7.3) * 0.06, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.sin(z * 3.1) * 0.02, 0)), new THREE.Vector3(1, 1, 1)));
    }
    for (let z = b.z0 + 1; z < b.z1; z += 2.5) {
      const y = bridgeTop(b, z);
      for (const s of [-1, 1]) posts.push(place(b.x + s * (BRIDGE_HALF + 0.1), y + 0.5, z));
      const z2 = Math.min(z + 2.5, b.z1 - 0.5), y2 = bridgeTop(b, z2);
      for (const s of [-1, 1]) {
        const m = new THREE.Matrix4().compose(new THREE.Vector3(b.x + s * (BRIDGE_HALF + 0.1), (y + y2) / 2 + 1.0, (z + z2) / 2), new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.atan2(y2 - y, z2 - z), 0, 0)), new THREE.Vector3(1, 1, Math.max(0.1, Math.hypot(z2 - z, y2 - y))));
        rails.push(m);
      }
    }
    for (let z = b.z0 + 8; z < b.z1 - 4; z += 8) {
      if (Math.abs(z - HALFWAY.z) < HALFWAY.r && bi === 1) continue;
      const y = bridgeTop(b, z), g = gy(b.x, z);
      if (g > y - 0.6) continue;
      for (const s of [-1, 1]) legs.push(new THREE.Matrix4().compose(new THREE.Vector3(b.x + s * (BRIDGE_HALF - 0.2), (y + Math.max(g, -8)) / 2, z), new THREE.Quaternion(), new THREE.Vector3(1, y - Math.max(g, -8), 1)));
    }
    instanced(scene, plankGeo, std(icy ? 0xc8dcea : 0x9a6a40, 0.85), planks, false);
    instanced(scene, new THREE.CylinderGeometry(0.09, 0.1, 1.1, 6), std(icy ? 0xe8f2fa : 0x6a4a2a, 0.9), posts);
    instanced(scene, new THREE.BoxGeometry(0.1, 0.1, 1), std(icy ? 0xa8d4f0 : 0x7a5434, 0.8), rails);
    instanced(scene, new THREE.CylinderGeometry(0.22, 0.26, 1, 8), std(icy ? 0xb8d8f0 : 0x5a3a22, 0.9), legs);
    if (icy) { // snow along the edges of the Frosty Bridge
      const snow: THREE.Matrix4[] = [];
      for (let z = b.z0 + 2; z < b.z1; z += 1.7) for (const s of [-1, 1]) snow.push(new THREE.Matrix4().compose(new THREE.Vector3(b.x + s * (BRIDGE_HALF - 0.25), bridgeTop(b, z) + 0.02, z), new THREE.Quaternion(), new THREE.Vector3(0.5, 0.18, 1)));
      instanced(scene, new THREE.SphereGeometry(0.6, 8, 6), std(0xffffff, 0.6), snow, false);
    }
    // lamps all the way along (they glow at night)
    for (let z = b.z0 + 12, k = 0; z < b.z1 - 6; z += 20, k++) {
      const s = k % 2 ? 1 : -1, x = b.x + s * (BRIDGE_HALF + 0.1), y = bridgeTop(b, z);
      mesh(scene, new THREE.CylinderGeometry(0.06, 0.08, 2.4, 6), std(0x333a40, 0.6), x, y + 1.2, z);
      mesh(scene, new THREE.SphereGeometry(0.24, 10, 8), lamp, x, y + 2.5, z).castShadow = false;
    }
  });

  // Halfway Island
  const I = HALFWAY;
  const sand = new THREE.Color(0xf2dca0), sandW = new THREE.Color(0xd8b878), deep = new THREE.Color(0x2a6a8a);
  ground(scene, I.x - I.r - 9, I.x + I.r + 9, I.z - I.r - 9, I.z + I.r + 9, 0.8, (x, z, h, c) => {
    c.copy(sand).lerp(sandW, fbm(x * 0.1, z * 0.1, 2) * 0.6);
    if (h < 0.3) c.lerp(deep, Math.min(1, (0.3 - h) / 3));
  });
  const palms: THREE.Matrix4[] = [];
  for (const [px, pz] of [[I.x - 7, I.z - 6], [I.x + 7, I.z - 7], [I.x - 8, I.z + 7]] as [number, number][]) {
    palms.push(place(px, gy(px, pz) - 0.1, pz, px));
    collision.add({ kind: 'cyl', x: px, z: pz, r: 0.3, top: 100, tall: true });
  }
  instanced(scene, palmGeometry(), vc(), palms);
  // the lighthouse (red and white stripes, a glowing light on top that spins)
  {
    const lx = I.x + 6.5, lz = I.z + 5, ly = gy(lx, lz);
    for (let k = 0; k < 5; k++) mesh(scene, new THREE.CylinderGeometry(1.5 - (k + 1) * 0.12, 1.5 - k * 0.12, 1.6, 16), std(k % 2 ? 0xffffff : 0xe23a3a, 0.6), lx, ly + 0.8 + k * 1.6, lz);
    collision.add({ kind: 'cyl', x: lx, z: lz, r: 1.5, top: 100, tall: true });
    const light = glow(0xfff0a0, 0.5); lights.push(light);
    mesh(scene, new THREE.CylinderGeometry(0.75, 0.75, 1.0, 12), light, lx, ly + 8.5, lz);
    mesh(scene, new THREE.ConeGeometry(1.1, 1.0, 12), std(0xe23a3a, 0.6), lx, ly + 9.5, lz);
    const beam = new THREE.Mesh(new THREE.ConeGeometry(1.2, 14, 12, 1, true), new THREE.MeshBasicMaterial({ color: 0xfff6c0, transparent: true, opacity: 0.14, depthWrite: false, side: THREE.DoubleSide }));
    beam.geometry.translate(0, -7, 0); beam.rotation.z = Math.PI / 2;
    const spin = new THREE.Group(); spin.position.set(lx, ly + 8.5, lz); spin.add(beam); scene.add(spin);
    movers.push({ update: (t) => { spin.rotation.y = t * 0.8; } });
  }
  // a bench to rest on, and a little treasure chest
  mesh(scene, new THREE.BoxGeometry(2.2, 0.12, 0.6), std(0x8a5a3a), I.x - 5, gy(I.x - 5, I.z - 1) + 0.55, I.z - 1);
  collision.add({ kind: 'box', minX: I.x - 6.1, maxX: I.x - 3.9, minZ: I.z - 1.3, maxZ: I.z - 0.7, top: gy(I.x - 5, I.z - 1) + 0.6 });
  for (const s of [-1, 1]) mesh(scene, new THREE.BoxGeometry(0.12, 0.55, 0.5), std(0x6a4a2a), I.x - 5 + s * 0.9, gy(I.x - 5, I.z - 1) + 0.27, I.z - 1);
  landSign(scene, collision, I.x + 4.5, I.z - 8, ['🏝️ Halfway Island', '↑ Jungle Island   ↓ Antarctica'], 0);
  // starfish on the sand
  for (let k = 0; k < 6; k++) {
    const a = k * 1.1, sx = I.x + Math.cos(a) * 8.5, sz = I.z + Math.sin(a) * 8.5, s = mesh(scene, new THREE.CylinderGeometry(0.3, 0.3, 0.06, 5), std(0xff8a5a, 0.7), sx, gy(sx, sz) + 0.04, sz);
    s.castShadow = false;
  }
}
