// Home buildings for each tier (procedural).
import * as THREE from 'three';
import { plankTexture, roofTexture, stoneTexture, barkTexture } from './textures';

function std(color: number, map?: THREE.Texture | null, rough = 0.85) {
  return new THREE.MeshStandardMaterial({ color, map: map ?? null, roughness: rough });
}
function box(g: THREE.Object3D, m: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number, ry = 0) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  mesh.position.set(x, y, z); mesh.rotation.y = ry;
  mesh.castShadow = true; mesh.receiveShadow = true;
  g.add(mesh); return mesh;
}
function cylinder(g: THREE.Object3D, m: THREE.Material, r: number, h: number, x: number, y: number, z: number, rx = 0, rz = 0) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 10), m);
  mesh.position.set(x, y, z); mesh.rotation.set(rx, 0, rz);
  mesh.castShadow = true; mesh.receiveShadow = true;
  g.add(mesh); return mesh;
}

/** Gable roof as a triangular prism. */
function roof(g: THREE.Object3D, m: THREE.Material, w: number, d: number, h: number, y: number, overhang = 0.4) {
  const W = w / 2 + overhang, D = d / 2 + overhang;
  const shape = new THREE.Shape();
  shape.moveTo(-W, 0); shape.lineTo(0, h); shape.lineTo(W, 0); shape.lineTo(-W, 0);
  const geo = new THREE.ExtrudeGeometry(shape, { depth: D * 2, bevelEnabled: false });
  geo.translate(0, 0, -D);
  // re-UV roughly so the tile texture lines up
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (pos.getZ(i) + D) / 3, (pos.getY(i) + Math.abs(pos.getX(i))) / 2);
  const mesh = new THREE.Mesh(geo, m);
  mesh.position.y = y; mesh.castShadow = true; mesh.receiveShadow = true;
  g.add(mesh); return mesh;
}

function windowPane(g: THREE.Object3D, w: number, h: number, x: number, y: number, z: number, ry = 0) {
  const frame = std(0xf2e6cf);
  const glass = new THREE.MeshStandardMaterial({ color: 0xffd98a, emissive: 0xffb84d, emissiveIntensity: 0.35, roughness: 0.3 });
  const f = box(g, frame, w + 0.12, h + 0.12, 0.08, x, y, z, ry);
  const p = box(g, glass, w, h, 0.1, x, y, z, ry);
  const bar = box(g, frame, 0.05, h, 0.12, x, y, z, ry);
  return [f, p, bar];
}

export interface HomeBuild { group: THREE.Group; halfW: number; halfD: number; }

export function buildHome(tier: number): HomeBuild {
  const g = new THREE.Group();
  const logs = std(0xffffff, plankTexture(0x8a6440, true));
  const wood = std(0xffffff, plankTexture(0x9b7048, false));
  const door = std(0x5e3b22, plankTexture(0x5e3b22, false));
  let halfW = 1.6, halfD = 1.4;

  if (tier === 0) {
    // Tiny lean-to shelter of sticks and leaves
    const bark = std(0xffffff, barkTexture(0x6b4f35));
    const leaves = std(0x7aa84a, null, 0.95);
    for (const x of [-1.3, 1.3]) cylinder(g, bark, 0.09, 2.0, x, 1.0, 1.0);
    cylinder(g, bark, 0.08, 2.8, 0, 2.0, 1.0, 0, Math.PI / 2);
    const r = box(g, leaves, 3.0, 0.15, 2.6, 0, 1.05, -0.05);
    r.rotation.x = -0.72;
    for (let i = -3; i <= 3; i++) {
      const s = cylinder(g, bark, 0.05, 2.6, i * 0.42, 1.05, -0.05, Math.PI / 2 - 0.72);
      s.position.y += 0.08;
    }
    const hay = std(0xd8b25a, null, 1);
    const bed = new THREE.Mesh(new THREE.SphereGeometry(0.75, 14, 8), hay);
    bed.scale.set(1.2, 0.25, 0.8); bed.position.set(0, 0.1, -0.1); bed.receiveShadow = true;
    g.add(bed);
    halfW = 1.5; halfD = 1.3;
  } else if (tier === 1) {
    // Small log cabin
    box(g, logs, 4, 2.6, 3.6, 0, 1.3, 0);
    for (const [x, z] of [[-2, -1.8], [2, -1.8], [-2, 1.8], [2, 1.8]]) cylinder(g, wood, 0.16, 2.8, x, 1.4, z);
    roof(g, std(0xffffff, roofTexture(0x7a4a2c)), 4, 3.6, 1.6, 2.6);
    box(g, door, 0.9, 1.7, 0.1, 0, 0.85, 1.82).name = 'door';
    windowPane(g, 0.7, 0.6, 1.25, 1.55, 1.82);
    box(g, std(0x6e665c, stoneTexture(0x8a857c)), 1.4, 0.15, 0.7, 0, 0.07, 2.2);
    halfW = 2.1; halfD = 1.9;
  } else if (tier === 2) {
    // Woodland house: stone base, chimney, porch, two windows
    const stone = std(0xffffff, stoneTexture(0x8a857c));
    box(g, stone, 6, 0.9, 5, 0, 0.45, 0);
    box(g, std(0xffffff, plankTexture(0xb5895a, false)), 6, 2.8, 5, 0, 2.3, 0);
    roof(g, std(0xffffff, roofTexture(0x5c6b3a)), 6, 5, 2.2, 3.7, 0.5);
    box(g, stone, 0.9, 3.2, 0.9, 1.8, 5.2, -1.2);
    box(g, door, 1.0, 2.0, 0.1, 0, 1.4, 2.53).name = 'door';
    windowPane(g, 0.9, 0.8, -1.8, 2.4, 2.53);
    windowPane(g, 0.9, 0.8, 1.8, 2.4, 2.53);
    windowPane(g, 0.9, 0.8, 3.03, 2.4, 0, Math.PI / 2);
    windowPane(g, 0.9, 0.8, -3.03, 2.4, 0, Math.PI / 2);
    // porch
    box(g, wood, 3.4, 0.2, 1.6, 0, 0.6, 3.3);
    for (const x of [-1.5, 1.5]) cylinder(g, wood, 0.1, 2.2, x, 1.7, 4.0);
    box(g, std(0xffffff, roofTexture(0x5c6b3a)), 3.8, 0.12, 2.0, 0, 2.85, 3.3);
    halfW = 3.1; halfD = 2.6;
  } else if (tier === 7) {
    // Grand Mansion: three white floors, a column porch, two wings, a pool
    const wallM = std(0xfbf6ec, null, 0.7);
    const trim = std(0xffffff, null, 0.5);
    const stone = std(0xffffff, stoneTexture(0xb8b2a6));
    const slate = std(0xffffff, roofTexture(0x3f4a5e));
    const gold = new THREE.MeshStandardMaterial({ color: 0xffc83a, metalness: 0.7, roughness: 0.25 });
    box(g, stone, 9.4, 1.2, 7.4, 0, 0.6, 0);
    box(g, wallM, 9, 5.4, 7, 0, 3.9, 0);
    box(g, trim, 9.3, 0.25, 7.3, 0, 4.0, 0);            // line between the floors
    box(g, trim, 9.4, 0.3, 7.4, 0, 6.65, 0);
    box(g, wallM, 8, 2.4, 6, 0, 7.8, 0);                // top floor
    roof(g, slate, 8, 6, 2.4, 9.0, 0.5);
    for (const x of [-3.2, 3.2]) { box(g, stone, 0.9, 2.6, 0.9, x, 10.3, -1.5); box(g, trim, 1.1, 0.2, 1.1, x, 11.6, -1.5); }
    // wings
    for (const sx of [-1, 1]) {
      box(g, stone, 3.2, 0.6, 5.4, sx * 6, 0.3, 0.2);
      box(g, wallM, 3, 4.2, 5, sx * 6, 2.7, 0.2);
      box(g, trim, 3.2, 0.25, 5.2, sx * 6, 4.85, 0.2);
      const r = roof(g, slate, 5, 3, 1.5, 4.95, 0.3);
      r.rotation.y = Math.PI / 2; r.position.x = sx * 6; r.position.z = 0.2;
      for (const y of [1.9, 3.7]) windowPane(g, 0.8, 1.0, sx * 6, y, 2.73);
      windowPane(g, 0.8, 1.0, sx * 7.53, 2.8, 0.2, Math.PI / 2);
    }
    // windows on every floor
    for (const x of [-3.5, -2.2, 2.2, 3.5]) windowPane(g, 0.8, 1.2, x, 2.7, 3.53);
    for (const x of [-3.5, -2.2, -0.75, 0.75, 2.2, 3.5]) windowPane(g, 0.8, 1.2, x, 5.2, 3.53);
    for (const x of [-2.8, -1.4, 0, 1.4, 2.8]) windowPane(g, 0.7, 0.9, x, 7.8, 3.03);
    // round window in the roof
    const ow = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.08, 8, 20), gold); ow.position.set(0, 9.9, 3.0); g.add(ow);
    // golden front door, porch and steps
    box(g, gold, 1.9, 2.7, 0.08, 0, 2.55, 3.51);
    box(g, std(0x2f4a8a, null, 0.5), 1.6, 2.4, 0.1, 0, 2.4, 3.53).name = 'door';
    box(g, stone, 5.2, 0.25, 2.2, 0, 1.1, 4.6);
    box(g, stone, 2.2, 0.25, 0.8, 0, 0.6, 6.0);
    // tall white columns holding up a triangle roof
    for (const x of [-2.2, -0.75, 0.75, 2.2]) {
      cylinder(g, trim, 0.2, 5.2, x, 3.8, 5.3);
      box(g, trim, 0.55, 0.2, 0.55, x, 1.3, 5.3);
      box(g, trim, 0.55, 0.2, 0.55, x, 6.35, 5.3);
    }
    box(g, trim, 5.6, 0.45, 2.4, 0, 6.65, 4.6);
    const ped = roof(g, wallM, 5.2, 2.2, 1.2, 6.85, 0.15); ped.position.z = 4.6;
    const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.28), gold); star.position.set(0, 7.3, 5.9); g.add(star);
    // lanterns by the door
    const lampM = new THREE.MeshStandardMaterial({ color: 0xffe0a0, emissive: 0xffb040, emissiveIntensity: 1.2 });
    for (const x of [-1.4, 1.4]) { const l = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 8), lampM); l.position.set(x, 3.3, 3.75); g.add(l); }
    // round bushes and a flag
    const bush = std(0x3f8a3f, null, 0.9);
    for (const x of [-3.6, 3.6, -4.6, 4.6]) { const b = new THREE.Mesh(new THREE.SphereGeometry(0.55, 12, 8), bush); b.position.set(x, 0.55, 4.4); b.castShadow = true; g.add(b); }
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.2, 6), std(0x777777, null, 0.4)); pole.position.set(0, 11.3, 0); g.add(pole);
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.6), new THREE.MeshStandardMaterial({ color: 0x3a7ad8, side: THREE.DoubleSide })); flag.position.set(0.5, 12.05, 0); g.add(flag);
    // swimming pool behind the left wing
    box(g, stone, 4.6, 0.2, 3.4, -6.2, 0.1, -5.0);
    const pool = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.06, 2.6), new THREE.MeshStandardMaterial({ color: 0x4ac8ff, emissive: 0x2a8ad8, emissiveIntensity: 0.35, roughness: 0.15 }));
    pool.position.set(-6.2, 0.23, -5.0); g.add(pool);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.35, 0.12, 8, 16), std(0xff5a5a, null, 0.6)); ring.rotation.x = Math.PI / 2; ring.position.set(-5.6, 0.3, -4.6); g.add(ring);
    halfW = 7.6; halfD = 3.6;
  } else if (tier >= 5) {
    // Crystal Castle (5) / Rainbow Palace (6)
    const palace = tier === 6;
    const wallM = palace ? std(0xfdf8f0, null, 0.6) : std(0xffffff, stoneTexture(0x9a96a8));
    const roofM = palace ? new THREE.MeshStandardMaterial({ color: 0xffc83a, metalness: 0.7, roughness: 0.25 }) : std(0x4a5ac8, null, 0.5);
    box(g, wallM, 10, 5, 6.4, 0, 2.5, -0.3);
    // battlements / trim
    for (let i = 0; i < 11; i++) box(g, wallM, 0.6, 0.6, 0.6, -5 + i, 5.3, 2.9);
    for (const [x, z] of [[-5.2, 2.6], [5.2, 2.6], [-5.2, -3.2], [5.2, -3.2]]) {
      const tw = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.2, 7.5, 16), wallM); tw.position.set(x, 3.75, z); tw.castShadow = true; g.add(tw);
      const top = palace ? new THREE.Mesh(new THREE.SphereGeometry(1.2, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), roofM) : new THREE.Mesh(new THREE.ConeGeometry(1.4, 2.6, 16), roofM);
      top.position.set(x, palace ? 7.5 : 8.8, z); top.castShadow = true; g.add(top);
      if (palace) { const sp = new THREE.Mesh(new THREE.ConeGeometry(0.15, 1.2, 8), roofM); sp.position.set(x, 9.2, z); g.add(sp); }
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.6, 6), std(0x555555, null, 0.5)); pole.position.set(x, palace ? 10.4 : 10.8, z); g.add(pole);
      const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.55), new THREE.MeshStandardMaterial({ color: palace ? 0xff5aa8 : 0xd8303a, side: THREE.DoubleSide })); flag.position.set(x + 0.45, palace ? 10.9 : 11.3, z); g.add(flag);
      for (let k = 0; k < 3; k++) windowPane(g, 0.5, 0.8, x, 2 + k * 1.8, z + 1.15);
    }
    // the big gate
    box(g, door, 2.2, 3.2, 0.15, 0, 1.6, 2.98).name = 'door';
    const arch = new THREE.Mesh(new THREE.TorusGeometry(1.1, 0.18, 8, 16, Math.PI), roofM); arch.position.set(0, 3.2, 3.0); g.add(arch);
    for (const x of [-3, 3]) windowPane(g, 1.0, 1.2, x, 3.2, 2.93);
    // crystals (castle) or a rainbow and fountain (palace)
    if (!palace) {
      const crys = new THREE.MeshStandardMaterial({ color: 0x9ae0ff, emissive: 0x4aa8ff, emissiveIntensity: 0.7, transparent: true, opacity: 0.85, roughness: 0.1 });
      for (const [x, z, s] of [[-3.5, 4.2, 0.8], [3.5, 4.2, 0.9], [-1.8, 4.6, 0.5], [1.8, 4.6, 0.6], [0, 6.2, 0.4]]) { const c = new THREE.Mesh(new THREE.OctahedronGeometry(s), crys); c.scale.y = 2; c.position.set(x, s * 1.6, z); g.add(c); }
      for (let i = 0; i < 4; i++) { const c = new THREE.Mesh(new THREE.OctahedronGeometry(0.5), crys); c.scale.y = 2.2; c.position.set(-3 + i * 2, 7, -0.3); g.add(c); }
    } else {
      const cols = [0xff4a5a, 0xff9a3a, 0xffe04a, 0x4ad86a, 0x4aa8ff, 0xb06aff];
      cols.forEach((c, k) => { const a = new THREE.Mesh(new THREE.TorusGeometry(7 - k * 0.35, 0.18, 8, 40, Math.PI), new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.25 })); a.position.set(0, 0, -3.6); g.add(a); });
      const dome = new THREE.Mesh(new THREE.SphereGeometry(2.2, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), roofM); dome.position.set(0, 5, -0.3); g.add(dome);
      const basin = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.5, 0.5, 20), wallM); basin.position.set(0, 0.25, 5.6); g.add(basin);
      const water = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.15, 0.05, 20), new THREE.MeshStandardMaterial({ color: 0x4ac8ff, emissive: 0x2a8ad8, emissiveIntensity: 0.4 })); water.position.set(0, 0.5, 5.6); g.add(water);
      const spout = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.2, 1.4, 10), wallM); spout.position.set(0, 1.1, 5.6); g.add(spout);
      const top = new THREE.Mesh(new THREE.SphereGeometry(0.35, 12, 8), new THREE.MeshStandardMaterial({ color: 0x9ae0ff, transparent: true, opacity: 0.7 })); top.position.set(0, 1.9, 5.6); g.add(top);
    }
    halfW = 6.4; halfD = 3.6;
  } else {
    // Large animal lodge: two storeys, wings, big roof, lanterns, flower boxes
    const stone = std(0xffffff, stoneTexture(0x7d7a72));
    box(g, stone, 9, 1.2, 7, 0, 0.6, 0);
    box(g, logs, 9, 2.8, 7, 0, 2.6, 0);
    box(g, std(0xffffff, plankTexture(0xc19a6b, false)), 8.4, 2.4, 6.4, 0, 5.2, 0);
    roof(g, std(0xffffff, roofTexture(0x8a3a2a)), 8.4, 6.4, 3.2, 6.4, 0.7);
    // side wings
    for (const sx of [-1, 1]) {
      box(g, logs, 3, 3.4, 5, sx * 6, 1.7, 0.2);
      const r = roof(g, std(0xffffff, roofTexture(0x8a3a2a)), 5, 3, 1.4, 3.4, 0.3);
      r.rotation.y = Math.PI / 2; r.position.x = sx * 6; r.position.z = 0.2;
      windowPane(g, 0.9, 0.8, sx * 6, 1.9, 2.73);
    }
    box(g, stone, 1.2, 4, 1.2, -2.6, 8.6, -1.6);
    box(g, door, 1.6, 2.4, 0.1, 0, 2.4, 3.53).name = 'door';
    for (const x of [-3, -1.6, 1.6, 3]) windowPane(g, 0.8, 0.9, x, 2.7, 3.53);
    for (const x of [-2.8, -0.9, 0.9, 2.8]) windowPane(g, 0.8, 0.9, x, 5.3, 3.23);
    // porch + steps
    box(g, wood, 5.2, 0.25, 2.2, 0, 1.1, 4.6);
    box(g, wood, 2.2, 0.25, 0.8, 0, 0.6, 6.0);
    for (const x of [-2.4, 2.4]) cylinder(g, wood, 0.14, 3.2, x, 2.6, 5.5);
    box(g, std(0xffffff, roofTexture(0x8a3a2a)), 5.8, 0.15, 2.6, 0, 4.2, 4.7);
    // flower boxes
    const flowers = [0xe4475b, 0xf2c14e, 0xb56be0, 0xf08a3c];
    for (const x of [-3, -1.6, 1.6, 3]) {
      box(g, wood, 1.0, 0.25, 0.3, x, 2.1, 3.7);
      for (let i = 0; i < 4; i++) {
        const f = new THREE.Mesh(new THREE.SphereGeometry(0.09, 6, 4), std(flowers[(i + Math.round(x)) & 3], null, 0.7));
        f.position.set(x - 0.35 + i * 0.23, 2.3, 3.7); g.add(f);
      }
    }
    // lanterns
    const lampM = new THREE.MeshStandardMaterial({ color: 0xffe0a0, emissive: 0xffb040, emissiveIntensity: 1.2 });
    for (const x of [-2.4, 2.4]) { const l = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), lampM); l.position.set(x, 3.4, 5.25); g.add(l); }
    halfW = 7.5; halfD = 3.6;
    if (tier === 4) {
      buildTreehouse(g, wood);
    }
  }
  return { group: g, halfW, halfD };
}

// ---------------------------------------------------------------------------
// Treehouse (Treehouse Mansion, tier 4): a real room high in a giant tree.
// Reached by a staircase from the front yard up the right side of the lodge,
// so you never have to go inside the lodge. All numbers are home-local.
// ---------------------------------------------------------------------------
export const TREEHOUSE = {
  deckY: 8,
  deck: { minX: 3.0, maxX: 10.2, minZ: -8.6, maxZ: -3.8 },
  cabin: { minX: 3.6, maxX: 9.6, minZ: -8.4, maxZ: -5.0, h: 2.8 },
  door: { minX: 5.85, maxX: 7.35 },
  trunk: { x: 6.6, z: -6.2 },
  stairs: { minX: 10.6, maxX: 12.0, startZ: 6.1, steps: 25, rise: 0.32, run: 0.42 },
  landing: { minX: 10.2, maxX: 12.0, minZ: -5.8, maxZ: -3.8 },
};

type Box = { minX: number; maxX: number; minZ: number; maxZ: number; top: number; bottom?: number };
/** Collision boxes for the treehouse, its stairs and the furniture inside (home-local). */
export function treehouseColliders(): { boxes: Box[]; trunk: { x: number; z: number; r: number; top: number } } {
  const T = TREEHOUSE, Y = T.deckY, C = T.cabin, S = T.stairs;
  const wallTop = Y + 3, wb = Y - 0.1;
  const boxes: Box[] = [
    { ...T.deck, top: Y, bottom: Y - 0.4 },
    { ...T.landing, top: Y, bottom: Y - 0.4 },
    // cabin walls (a doorway in the front)
    { minX: C.minX, maxX: C.maxX, minZ: C.minZ - 0.1, maxZ: C.minZ + 0.1, top: wallTop, bottom: wb },
    { minX: C.minX - 0.1, maxX: C.minX + 0.1, minZ: C.minZ, maxZ: C.maxZ, top: wallTop, bottom: wb },
    { minX: C.maxX - 0.1, maxX: C.maxX + 0.1, minZ: C.minZ, maxZ: C.maxZ, top: wallTop, bottom: wb },
    { minX: C.minX, maxX: T.door.minX, minZ: C.maxZ - 0.1, maxZ: C.maxZ + 0.1, top: wallTop, bottom: wb },
    { minX: T.door.maxX, maxX: C.maxX, minZ: C.maxZ - 0.1, maxZ: C.maxZ + 0.1, top: wallTop, bottom: wb },
    // porch railings (the right side is open where the stairs arrive)
    { minX: T.deck.minX, maxX: T.deck.maxX, minZ: T.deck.maxZ - 0.15, maxZ: T.deck.maxZ + 0.05, top: Y + 1, bottom: wb },
    { minX: T.deck.minX - 0.05, maxX: T.deck.minX + 0.15, minZ: T.deck.minZ, maxZ: T.deck.maxZ, top: Y + 1, bottom: wb },
    { minX: T.deck.maxX - 0.15, maxX: T.deck.maxX + 0.05, minZ: T.deck.minZ, maxZ: T.landing.minZ, top: Y + 1, bottom: wb },
    // the landing's outer rail
    { minX: T.landing.maxX - 0.1, maxX: T.landing.maxX + 0.1, minZ: T.landing.minZ, maxZ: T.landing.maxZ - 0.5, top: Y + 1, bottom: wb },
    { minX: T.landing.minX, maxX: T.landing.maxX, minZ: T.landing.minZ - 0.1, maxZ: T.landing.minZ + 0.1, top: Y + 1, bottom: wb },
    // furniture
    { minX: 3.8, maxX: 5.6, minZ: -8.35, maxZ: -7.85, top: Y + 1.9, bottom: wb },   // bookshelf
    { minX: 8.1, maxX: 9.35, minZ: -8.3, maxZ: -7.55, top: Y + 0.7, bottom: wb },    // toy chest
  ];
  for (let i = 0; i < S.steps; i++) {
    const top = S.rise * (i + 1);
    boxes.push({ minX: S.minX, maxX: S.maxX, minZ: S.startZ - (i + 1) * S.run, maxZ: S.startZ - i * S.run, top, bottom: top - 0.35 });
  }
  return { boxes, trunk: { x: T.trunk.x, z: T.trunk.z, r: 1.3, top: Y - 0.4 } };
}

/** Materials of the treehouse roof and walls, faded out while you're inside so the camera can see you. */
export const TREEHOUSE_FADE = 'treehouseFade';

function buildTreehouse(g: THREE.Group, wood: THREE.Material) {
  const T = TREEHOUSE, Y = T.deckY, C = T.cabin, S = T.stairs;
  const bark = std(0xffffff, barkTexture(0x6b4f35));
  const plank = std(0xffffff, plankTexture(0xc8a070, false));
  const rail = std(0xa87a4a, null, 0.85);
  // the giant tree: trunk up to the deck, branches, and a big leafy canopy over the roof
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.6, Y, 14), bark); trunk.position.set(T.trunk.x, Y / 2, T.trunk.z); trunk.castShadow = true; g.add(trunk);
  for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.4, 3.4, 8), bark);
    b.position.set(T.trunk.x + dx * 1.6, Y - 1.3, T.trunk.z + dz * 1.1); b.rotation.set(dz * 0.75, 0, -dx * 0.75); b.castShadow = true; g.add(b);
  }
  for (const [dx, dz] of [[-2.9, -2.2], [2.9, -2.2], [-2.9, 1.0], [2.9, 1.0]]) cylinder(g, bark, 0.18, Y, T.trunk.x + dx, Y / 2, T.trunk.z + dz); // support posts
  const leafM = std(0x4a9a3a, null, 0.9);
  for (const [x, y, z, r] of [[6.6, 15.2, -6.6, 3.6], [3.6, 13.6, -6.2, 2.6], [9.6, 13.8, -7.2, 2.7], [6.6, 13.4, -9.4, 2.5], [8.2, 14.6, -4.6, 2.2]]) {
    const l = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 10), leafM); l.position.set(x, y, z); l.castShadow = true; g.add(l);
  }
  // deck + porch railings
  const dw = T.deck.maxX - T.deck.minX, dd = T.deck.maxZ - T.deck.minZ;
  box(g, wood, dw, 0.3, dd, (T.deck.minX + T.deck.maxX) / 2, Y - 0.15, (T.deck.minZ + T.deck.maxZ) / 2);
  const railRun = (x0: number, z0: number, x1: number, z1: number) => {
    const len = Math.hypot(x1 - x0, z1 - z0), ry = Math.atan2(x1 - x0, z1 - z0);
    box(g, rail, 0.1, 0.1, len, (x0 + x1) / 2, Y + 0.95, (z0 + z1) / 2, ry);
    box(g, rail, 0.08, 0.08, len, (x0 + x1) / 2, Y + 0.5, (z0 + z1) / 2, ry);
    for (let k = 0; k <= Math.round(len / 1.2); k++) { const f = k / Math.max(1, Math.round(len / 1.2)); cylinder(g, rail, 0.06, 1.0, x0 + (x1 - x0) * f, Y + 0.5, z0 + (z1 - z0) * f); }
  };
  railRun(T.deck.minX + 0.05, T.deck.maxZ - 0.05, T.deck.maxX - 0.05, T.deck.maxZ - 0.05);
  railRun(T.deck.minX + 0.05, T.deck.minZ, T.deck.minX + 0.05, T.deck.maxZ - 0.05);
  railRun(T.deck.maxX - 0.05, T.deck.minZ, T.deck.maxX - 0.05, T.landing.minZ);
  // the room: plank walls with windows and a doorway, a green roof (these fade when you're inside)
  const wallM = std(0xffffff, plankTexture(0xc8a070, false)); wallM.transparent = true; wallM.name = TREEHOUSE_FADE;
  const roofM = std(0xffffff, roofTexture(0x3a7a4a)); roofM.transparent = true; roofM.name = TREEHOUSE_FADE;
  const cw = C.maxX - C.minX, cd = C.maxZ - C.minZ, cx = (C.minX + C.maxX) / 2, cz = (C.minZ + C.maxZ) / 2, wy = Y + C.h / 2;
  box(g, wallM, cw, C.h, 0.16, cx, wy, C.minZ);
  // side walls with a window hole
  for (const x of [C.minX, C.maxX]) {
    box(g, wallM, 0.16, C.h, 0.9, x, wy, C.minZ + 0.45);
    box(g, wallM, 0.16, C.h, 0.9, x, wy, C.maxZ - 0.45);
    box(g, wallM, 0.16, 1.0, cd - 1.8, x, Y + 0.5, cz);
    box(g, wallM, 0.16, 0.6, cd - 1.8, x, Y + C.h - 0.3, cz);
  }
  // front wall with a doorway
  box(g, wallM, T.door.minX - C.minX, C.h, 0.16, (C.minX + T.door.minX) / 2, wy, C.maxZ);
  box(g, wallM, C.maxX - T.door.maxX, C.h, 0.16, (T.door.maxX + C.maxX) / 2, wy, C.maxZ);
  box(g, wallM, T.door.maxX - T.door.minX, 0.35, 0.16, (T.door.minX + T.door.maxX) / 2, Y + C.h - 0.175, C.maxZ);
  { const r = roof(g, roofM, cw, cd, 1.4, Y + C.h, 0.35); r.position.x = cx; r.position.z = cz; }
  box(g, plank, cw - 0.1, 0.06, cd - 0.1, cx, Y + 0.03, cz); // floorboards
  // welcome sign over the doorway
  { const cv = document.createElement('canvas'); cv.width = 256; cv.height = 64; const x = cv.getContext('2d')!;
    x.fillStyle = '#7a4a22'; x.fillRect(0, 0, 256, 64); x.fillStyle = '#fff2c8'; x.font = 'bold 30px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('🌳 TREEHOUSE', 128, 34);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 0.48), new THREE.MeshStandardMaterial({ map: new THREE.CanvasTexture(cv), roughness: 0.8, transparent: true, name: TREEHOUSE_FADE }));
    sign.position.set((T.door.minX + T.door.maxX) / 2, Y + C.h + 0.05, C.maxZ + 0.1); g.add(sign); }
  // ---- stuff inside ----
  // rug
  const rug = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.3, 0.03, 24), std(0xd8507a, null, 0.95)); rug.scale.z = 0.75; rug.position.set(6.6, Y + 0.07, -6.7); g.add(rug);
  // bookshelf with colourful books
  box(g, wood, 1.8, 1.9, 0.45, 4.7, Y + 0.95, -8.1);
  const bookCols = [0xe4475b, 0x4aa8ff, 0xf2c14e, 0x4ad86a, 0xb06aff, 0xff9a3a];
  for (const sy of [0.45, 1.05, 1.62]) for (let k = 0; k < 7; k++) box(g, std(bookCols[(k + Math.round(sy * 3)) % 6], null, 0.7), 0.18, 0.42 + (k % 3) * 0.05, 0.32, 3.98 + k * 0.23, Y + sy, -8.0);
  // toy chest
  box(g, std(0x8a4a2a, null, 0.8), 1.2, 0.6, 0.7, 8.7, Y + 0.32, -7.92);
  const lid = box(g, std(0xa85a32, null, 0.8), 1.25, 0.12, 0.75, 8.7, Y + 0.68, -7.92);
  box(g, std(0xf2c14e, null, 0.4), 0.18, 0.2, 0.04, 8.7, Y + 0.5, -7.55);
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 8), std(0xe4475b, null, 0.5)); ball.position.set(8.1, Y + 0.2, -7.2); g.add(ball);
  const ted = std(0xb07a4a, null, 0.95);   // a teddy bear sitting on the chest
  for (const [x, y, z, r] of [[8.85, 0.98, -7.9, 0.2], [8.85, 1.3, -7.88, 0.14], [8.74, 1.42, -7.88, 0.05], [8.96, 1.42, -7.88, 0.05]] as number[][]) { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), ted); m.position.set(x, Y + y, z); g.add(m); }
  void lid;
  // telescope at the right window
  const brass = new THREE.MeshStandardMaterial({ color: 0xd8a830, metalness: 0.7, roughness: 0.3 });
  for (const a of [0, 2.1, 4.2]) { const leg = cylinder(g, std(0x3a2a1a), 0.03, 1.1, 9.0 + Math.cos(a) * 0.22, Y + 0.5, -6.2 + Math.sin(a) * 0.22); leg.rotation.set(Math.sin(a) * 0.25, 0, -Math.cos(a) * 0.25); }
  const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.12, 1.1, 12), brass); tube.position.set(9.15, Y + 1.15, -6.2); tube.rotation.z = -1.2; tube.castShadow = true; g.add(tube);
  // hammock strung across the left side
  for (const z of [-7.3, -5.6]) cylinder(g, rail, 0.05, 1.6, 4.1, Y + 0.8, z);
  const ham = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x4ac0b0, roughness: 0.9, side: THREE.DoubleSide }));
  ham.scale.set(0.45, 0.35, 0.85); ham.position.set(4.1, Y + 1.25, -6.45); g.add(ham);
  // beanbags
  for (const [x, z, c] of [[7.3, -6.9, 0xf2c14e], [6.0, -6.1, 0xb06aff]] as number[][]) { const bb = new THREE.Mesh(new THREE.SphereGeometry(0.45, 14, 10), std(c, null, 0.95)); bb.scale.y = 0.6; bb.position.set(x, Y + 0.27, z); g.add(bb); }
  // glowing lanterns
  const lampM = new THREE.MeshStandardMaterial({ color: 0xffe0a0, emissive: 0xffb040, emissiveIntensity: 1.2 });
  for (const [x, z] of [[4.4, -5.3], [8.8, -5.3], [6.6, -8.1]]) { const l = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), lampM); l.position.set(x, Y + C.h - 0.5, z); g.add(l); cylinder(g, rail, 0.015, 0.35, x, Y + C.h - 0.25, z); }
  // ---- the staircase from the front yard up the right side ----
  for (let i = 0; i < S.steps; i++) {
    const top = S.rise * (i + 1);
    box(g, wood, S.maxX - S.minX, 0.12, S.run + 0.04, (S.minX + S.maxX) / 2, top - 0.06, S.startZ - (i + 0.5) * S.run);
  }
  const len = S.steps * S.run, rise = S.steps * S.rise, slope = Math.atan2(rise, len), hyp = Math.hypot(len, rise);
  for (const x of [S.minX + 0.05, S.maxX - 0.05]) {
    const sg = box(g, wood, 0.12, 0.35, hyp, x, rise / 2 - 0.2, S.startZ - len / 2); sg.rotation.x = -slope;   // stringers
    const hr = box(g, rail, 0.08, 0.08, hyp, x, rise / 2 + 0.85, S.startZ - len / 2); hr.rotation.x = -slope; // handrails
  }
  for (let k = 0; k <= 5; k++) { // posts down to the ground
    const z = S.startZ - (k / 5) * len, h = (k / 5) * rise;
    for (const x of [S.minX + 0.05, S.maxX - 0.05]) cylinder(g, rail, 0.06, h + 0.9, x, (h + 0.9) / 2, z);
  }
  // top landing joining the porch
  const L = T.landing;
  box(g, wood, L.maxX - L.minX, 0.3, L.maxZ - L.minZ, (L.minX + L.maxX) / 2, Y - 0.15, (L.minZ + L.maxZ) / 2);
  railRun(L.maxX - 0.05, L.minZ, L.maxX - 0.05, L.maxZ - 0.5);
  railRun(L.minX, L.minZ + 0.05, L.maxX - 0.05, L.minZ + 0.05);
  cylinder(g, bark, 0.18, Y, L.maxX - 0.1, Y / 2, L.minZ + 0.1);
}
