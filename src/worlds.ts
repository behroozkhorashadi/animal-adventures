// Fun Worlds: 10 whole little worlds you travel to, each with its own game to play.
// They're built only while you're in one (and taken away when you leave) so the game stays fast.
import * as THREE from 'three';
import { CollisionWorld, Collider } from './terrain';
import { FUN_WORLD } from './config';
import { signTexture } from './textures';
import { buildPlayerAnimal, animateRig, disposeRig, AnimalRig } from './animals';
import { SKINS, Species } from './config';

export interface FunWorldDef { id: string; name: string; emoji: string; blurb: string; game: string; ground: number; gravity?: number }
export const FUN_WORLDS: FunWorldDef[] = [
  { id: 'candy', name: 'Candy Land', emoji: '🍭', blurb: 'Lollipop trees, gumdrop hills and a chocolate river.', game: 'Candy Gobble', ground: 0xffb8dc },
  { id: 'volcano', name: 'Volcano Island', emoji: '🌋', blurb: 'A rumbling volcano. Can you dodge the lava blobs?', game: 'Lava Dodge', ground: 0x4a3430 },
  { id: 'moon', name: 'Moon Base', emoji: '🌙', blurb: 'Super floaty jumps, craters and a rocket ship!', game: 'Star Hop', ground: 0xb8b8c4, gravity: 0.35 },
  { id: 'clouds', name: 'Cloud Kingdom', emoji: '☁️', blurb: 'Jump up the fluffy clouds to the castle in the sky.', game: 'Cloud Climb', ground: 0xeef4ff },
  { id: 'race', name: 'Rainbow Race', emoji: '🏁', blurb: 'A rainbow race track. Race three speedy animals!', game: 'The Big Race', ground: 0x6ac85a },
  { id: 'soccer', name: 'Soccer Field', emoji: '⚽', blurb: 'Kick the ball past the penguin goalie!', game: 'Goal!', ground: 0x4aa84a },
  { id: 'moles', name: 'Mole Meadow', emoji: '🐹', blurb: 'Cheeky moles pop out of their holes. Bop them!', game: 'Bop the Moles', ground: 0x8ad05a },
  { id: 'disco', name: 'Disco Island', emoji: '🪩', blurb: 'Flashing dance floor and a giant disco ball. Dance-off!', game: 'Dance-off', ground: 0x2a2050 },
  { id: 'snow', name: 'Snowball Fort', emoji: '❄️', blurb: 'Snow forts and sneaky snowmen. Snowball fight!', game: 'Snowball Toss', ground: 0xf4f8ff },
  { id: 'water', name: 'Splash Water Park', emoji: '💦', blurb: 'A giant water slide, a pool, splash geysers and rubber ducks!', game: 'Duck Dash', ground: 0xbfe6f0 },
];
export function funWorldCenter(i: number) { return { x: FUN_WORLD.x0 + i * FUN_WORLD.step, z: FUN_WORLD.z }; }
export function funWorldIndex(x: number, z: number) {
  if (z > FUN_WORLD.z + 300) return -1;
  const i = Math.round((x - FUN_WORLD.x0) / FUN_WORLD.step);
  return i >= 0 && i < FUN_WORLDS.length ? i : -1;
}

/** What the worlds need from the game. */
export interface FunHost {
  scene: THREE.Scene; collision: CollisionWorld; pos: THREE.Vector3;
  yaw(): number; setYaw(y: number): void;
  launch(vy: number): void;
  wade(y: number): void;
  grounded(): boolean;
  runSpeed(): number;
  frozen(): boolean;
  toast(t: string, kind?: '' | 'good' | 'bad' | 'gold', ms?: number): void;
  sfx(k: 'coin' | 'hit' | 'hurt' | 'win' | 'boing' | 'splash' | 'click' | 'miss' | 'jump' | 'bell' | 'lose'): void;
  sparkle(p: THREE.Vector3, color: number, n: number): void;
  ride(pts: THREE.Vector3[], times: number[]): void;
  reward(id: string, won: boolean): number;
  goHome(): void;
  species(): Species;
}

const std = (color: number, rough = 0.8, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) => new THREE.MeshStandardMaterial({ color, roughness: rough, ...extra });
const glow = (color: number, i = 0.7) => new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: i, roughness: 0.4 });
const rand = (a: number, b: number) => a + Math.random() * (b - a);

interface Activity {
  title: string; howTo: string; seconds: number; goal: number;
  /** what the score is called, e.g. "candies" */
  unit: string;
  lives?: number;
  /** a race or climb: lower time is better, and you win by finishing */
  finish?: boolean;
  begin(): void; tick(dt: number, t: number): void; cleanup(): void;
  /** pressed 1 or 2 during the game (return true if the game used it) */
  attack?(): boolean;
  key?(code: string): void;
}

export class FunWorlds {
  current = -1;
  private group: THREE.Group | null = null;
  private cols: Collider[] = [];
  private tickers: ((dt: number, t: number) => void)[] = [];
  private actions: { x: number; z: number; r: number; label: () => string; fn: () => void; y?: number }[] = [];
  private act: Activity | null = null;
  private actT = 0;
  private score = 0;
  private lives = 0;
  private countdown = 0;
  private hud: HTMLDivElement | null = null;
  private wadeIn: ((x: number, z: number) => boolean) | null = null;
  private rigs: AnimalRig[] = [];

  constructor(private h: FunHost) {
    window.addEventListener('keydown', (e) => { if (this.act && this.countdown <= 0) this.act.key?.(e.code); });
  }
  get def() { return this.current >= 0 ? FUN_WORLDS[this.current] : null; }
  get gravity() { return this.def?.gravity ?? 1; }
  get playing() { return !!this.act; }

  /** Every frame: build the world you walked into, run its game. */
  update(dt: number, t: number) {
    const i = funWorldIndex(this.h.pos.x, this.h.pos.z);
    if (i !== this.current) { this.clear(); if (i >= 0) this.build(i); }
    if (this.current < 0) return;
    for (const f of this.tickers) f(dt, t);
    // the pool in the water park: wade in the water
    if (this.wadeIn && this.wadeIn(this.h.pos.x, this.h.pos.z) && this.h.pos.y < 0.15) this.h.wade(-0.6);
    if (this.act) this.runActivity(dt, t);
  }
  /** The A button in a fun world. */
  action(): { label: string; fn: () => void } | null {
    if (this.current < 0) return null;
    const p = this.h.pos;
    for (const a of this.actions) if (Math.hypot(p.x - a.x, p.z - a.z) < a.r && (a.y === undefined || Math.abs(p.y - a.y) < 1.6)) return { label: a.label(), fn: a.fn };
    return null;
  }
  attack(): boolean { return !!this.act && this.countdown <= 0 && !!this.act.attack?.(); }

  // ---- building and clearing
  private clear() {
    this.stopActivity(false);
    if (this.group) {
      this.group.traverse((o) => { const m = o as THREE.Mesh; if (m.geometry) m.geometry.dispose(); });
      this.group.removeFromParent(); this.group = null;
    }
    for (const c of this.cols) this.h.collision.remove(c);
    for (const r of this.rigs) disposeRig(r);
    this.cols = []; this.tickers = []; this.actions = []; this.wadeIn = null; this.rigs = [];
    this.current = -1;
  }
  private col(c: Collider) { this.cols.push(this.h.collision.add(c)); }
  private mesh(geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, parent?: THREE.Object3D) {
    const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; (parent ?? this.group!).add(m); return m;
  }
  /** a solid box you can stand on */
  private block(mat: THREE.Material, cx: number, cz: number, w: number, d: number, bottom: number, top: number) {
    this.mesh(new THREE.BoxGeometry(w, top - bottom, d), mat, cx, (top + bottom) / 2, cz);
    this.col({ kind: 'box', minX: cx - w / 2, maxX: cx + w / 2, minZ: cz - d / 2, maxZ: cz + d / 2, top, bottom: bottom > 0.3 ? bottom : undefined });
  }
  private sign(text: string, x: number, z: number, y = 2.2, rotY = 0) {
    const s = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 1.2), new THREE.MeshStandardMaterial({ map: signTexture([text], 640, 182), roughness: 0.8, side: THREE.DoubleSide }));
    s.position.set(x, y, z); s.rotation.y = rotY; this.group!.add(s);
    this.mesh(new THREE.CylinderGeometry(0.08, 0.08, y, 6), std(0x7a5a3a), x, y / 2 - 0.3, z);
  }
  private rig(species: Species, scale = 1) {
    const skins = SKINS.filter((k) => k.species === species);
    const r = buildPlayerAnimal(species, skins[Math.floor(Math.random() * skins.length)] ?? skins[0], Math.random() < 0.5);
    r.root.scale.setScalar(scale); this.group!.add(r.root); this.rigs.push(r); return r;
  }

  private build(i: number) {
    const w = FUN_WORLDS[i], { x, z } = funWorldCenter(i);
    this.current = i;
    this.group = new THREE.Group(); this.h.scene.add(this.group);
    const ground = this.mesh(new THREE.CircleGeometry(75, 48), std(w.ground, 0.95), x, 0, z); ground.rotation.x = -Math.PI / 2; ground.castShadow = false;
    // the start pad and the way home
    const pad = this.mesh(new THREE.CylinderGeometry(1.6, 1.6, 0.08, 24), glow(0x7ad8ff, 0.5), x - 5, 0.04, z + 26); pad.castShadow = false;
    this.sign(`${w.emoji} ${w.game}`, x - 5, z + 28.6, 2.4);
    this.actions.push({ x: x - 5, z: z + 26, r: 2.2, label: () => (this.act ? `🏳️ Stop ${w.game}` : `▶ Play ${w.game}!`), fn: () => (this.act ? this.stopActivity(true) : this.startActivity()) });
    const portal = this.mesh(new THREE.TorusGeometry(1.5, 0.18, 10, 32), glow(0xc87aff, 0.9), x + 6, 1.7, z + 30); void portal;
    const swirl = this.mesh(new THREE.CircleGeometry(1.35, 32), new THREE.MeshBasicMaterial({ color: 0xe0b8ff, transparent: true, opacity: 0.5, side: THREE.DoubleSide }), x + 6, 1.7, z + 30);
    this.tickers.push((_dt, t) => { swirl.rotation.z = t; });
    this.actions.push({ x: x + 6, z: z + 30, r: 2.4, label: () => '🌀 Go home through the portal', fn: () => this.h.goHome() });
    // a ring of themed things around the edge so it feels like its own little world
    const builders = [buildCandy, buildVolcano, buildMoon, buildClouds, buildRace, buildSoccer, buildMoles, buildDisco, buildSnow, buildWater];
    builders[i].call(this, x, z);
    setTimeout(() => this.h.toast(`${w.emoji} Welcome to ${w.name}! ${w.blurb} Stand on the glowing pad and press A to play ${w.game}.`, 'gold', 5200), 600);
  }

  // ---- the game you play in each world
  private makers: Record<string, (x: number, z: number) => Activity> = {};
  private startActivity() {
    if (this.current < 0 || this.act) return;
    const w = FUN_WORLDS[this.current], { x, z } = funWorldCenter(this.current);
    const make = this.makers[w.id]; if (!make) return;
    this.act = make(x, z);
    this.actT = 0; this.score = 0; this.lives = this.act.lives ?? 0; this.countdown = 3;
    this.act.begin();
    this.h.sfx('click');
    this.h.toast(`${w.emoji} ${this.act.title}: ${this.act.howTo}`, 'gold', 4800);
    if (!this.hud) {
      this.hud = document.createElement('div');
      this.hud.style.cssText = 'position:fixed;bottom:150px;left:50%;transform:translateX(-50%);z-index:30;background:rgba(40,20,80,0.88);color:#fff;border-radius:16px;padding:8px 18px;font-weight:900;font-size:18px;pointer-events:none;white-space:nowrap;text-align:center';
      document.body.append(this.hud);
    }
  }
  private stopActivity(byYou: boolean) {
    if (!this.act) return;
    this.act.cleanup(); this.act = null;
    this.hud?.remove(); this.hud = null;
    if (byYou) this.h.toast('🏳️ Game stopped. Press A on the pad to play again!', '', 2400);
  }
  private finishActivity(won: boolean, text: string) {
    const w = this.def!, a = this.act!;
    const coins = this.h.reward(w.id, won);
    this.h.sfx(won ? 'win' : 'lose');
    if (won) for (let k = 0; k < 3; k++) this.h.sparkle(this.h.pos.clone().setY(this.h.pos.y + 1.5 + k * 0.4), [0xffd34a, 0xff7ad8, 0x7ad8ff][k], 26);
    this.h.toast(`${won ? '🏆' : '🙂'} ${text}${coins ? ` +${coins} coins!` : won ? ' (You already got today\'s coins here: come back tomorrow for more!)' : ''} Press A on the pad to play again.`, won ? 'gold' : 'good', 5600);
    void a; this.stopActivity(false);
  }
  /** for games to call */
  addScore(n = 1, at?: THREE.Vector3, color = 0xffd34a) {
    this.score += n; this.h.sfx('coin');
    if (at) this.h.sparkle(at, color, 12);
  }
  loseLife(at?: THREE.Vector3) {
    this.lives -= 1; this.h.sfx('hurt');
    if (at) this.h.sparkle(at, 0xff5a2a, 14);
  }
  private runActivity(dt: number, t: number) {
    const a = this.act!;
    if (this.countdown > 0) {
      const before = Math.ceil(this.countdown);
      this.countdown -= dt;
      if (Math.ceil(this.countdown) !== before && this.countdown > 0) this.h.sfx('click');
      if (this.countdown <= 0) this.h.sfx('bell');
      if (this.hud) this.hud.textContent = this.countdown > 0 ? `${a.title}: get ready… ${Math.ceil(this.countdown)}` : 'GO!';
      return;
    }
    this.actT += dt;
    a.tick(dt, t);
    if (!this.act) return;   // the game finished itself
    const left = Math.max(0, a.seconds - this.actT);
    if (this.hud) {
      const hearts = a.lives ? `   ${'❤️'.repeat(Math.max(0, this.lives))}${'🤍'.repeat(Math.max(0, a.lives - this.lives))}` : '';
      this.hud.textContent = a.lives ? `${a.title}   ⏱ ${Math.ceil(left)}s${hearts}` : a.finish ? `${a.title}   ⏱ ${this.actT.toFixed(1)}s${this.score ? `   ${this.score}/${a.goal} ${a.unit}` : ''}${hearts}` : `${a.title}   ⏱ ${Math.ceil(left)}s   ⭐ ${this.score}/${a.goal} ${a.unit}${hearts}`;
    }
    if (a.lives && this.lives <= 0) { this.finishActivity(false, `Oh no, out of hearts! You lasted ${this.actT.toFixed(0)} seconds. Try again!`); return; }
    if (!a.finish && this.score >= a.goal && !a.lives) { this.finishActivity(true, `You did it! ${this.score} ${a.unit} in ${this.actT.toFixed(0)} seconds!`); return; }
    if (left <= 0) {
      if (a.lives) this.finishActivity(true, `You survived ${a.seconds} seconds with ${this.lives} heart${this.lives === 1 ? '' : 's'} left!`);
      else if (a.finish) this.finishActivity(false, 'Out of time! So close. Try again!');
      else this.finishActivity(this.score >= a.goal, this.score >= a.goal ? `You did it! ${this.score} ${a.unit}!` : `Time's up! You got ${this.score} ${a.unit}. You need ${a.goal} to win. Try again!`);
    }
  }
  /** a race or climb game says it's done */
  done(won: boolean, text: string) { if (this.act) this.finishActivity(won, text); }
  get time() { return this.actT; }
  get host() { return this.h; }
  get root() { return this.group!; }
  addTicker(f: (dt: number, t: number) => void) { this.tickers.push(f); }
  addAction(a: { x: number; z: number; r: number; label: () => string; fn: () => void; y?: number }) { this.actions.push(a); }
  setWade(f: (x: number, z: number) => boolean) { this.wadeIn = f; }
  m(geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, parent?: THREE.Object3D) { return this.mesh(geo, mat, x, y, z, parent); }
  b(mat: THREE.Material, cx: number, cz: number, w: number, d: number, bottom: number, top: number) { this.block(mat, cx, cz, w, d, bottom, top); }
  c(c: Collider) { this.col(c); }
  s(text: string, x: number, z: number, y?: number, r?: number) { this.sign(text, x, z, y, r); }
  animal(species: Species, scale?: number) { return this.rig(species, scale); }
  game(id: string, f: (x: number, z: number) => Activity) { this.makers[id] = f; }
  get near() { return (p: THREE.Vector3, r: number, dy = 1.6) => Math.hypot(this.h.pos.x - p.x, this.h.pos.z - p.z) < r && Math.abs(this.h.pos.y + 0.6 - p.y) < dy; }
}

// A little "collect the floating things" game used by a few worlds.
function collectGame(W: FunWorlds, o: { title: string; howTo: string; unit: string; seconds: number; goal: number; count: number; spot: () => THREE.Vector3; make: () => THREE.Object3D; color: number }): Activity {
  let items: THREE.Object3D[] = [];
  const spawn = () => { const it = o.make(); it.position.copy(o.spot()); it.userData.baseY = it.position.y; W.root.add(it); items.push(it); };
  return {
    title: o.title, howTo: o.howTo, unit: o.unit, seconds: o.seconds, goal: o.goal,
    begin() { for (let i = 0; i < o.count; i++) spawn(); },
    tick(_dt, t) {
      for (const it of [...items]) {
        it.rotation.y = t * 2; it.position.y = it.userData.baseY + Math.sin(t * 3 + it.position.x) * 0.15;
        if (W.near(it.position, 1.4)) { W.addScore(1, it.position.clone(), o.color); it.removeFromParent(); items = items.filter((q) => q !== it); spawn(); }
      }
    },
    cleanup() { for (const it of items) it.removeFromParent(); items = []; },
  };
}

// ---------------------------------------------------------------------------------------------
// 1. Candy Land: gobble candies
function buildCandy(this: FunWorlds, x: number, z: number) {
  const W = this;
  const colors = [0xff5aa8, 0x7ad8ff, 0xffe04a, 0x9aff7a, 0xc87aff, 0xff9a4a];
  // lollipop trees
  for (let k = 0; k < 16; k++) {
    const a = (k / 16) * Math.PI * 2, r = 30 + (k % 3) * 3, lx = x + Math.cos(a) * r, lz = z + Math.sin(a) * r;
    W.m(new THREE.CylinderGeometry(0.15, 0.15, 4, 8), std(0xffffff, 0.5), lx, 2, lz);
    const pop = W.m(new THREE.CylinderGeometry(1.4, 1.4, 0.35, 24), std(colors[k % colors.length], 0.35), lx, 4.6, lz); pop.rotation.x = Math.PI / 2; pop.lookAt(x, 4.6, z); pop.rotateX(Math.PI / 2);
    W.c({ kind: 'cyl', x: lx, z: lz, r: 0.3, top: 6, tall: true });
  }
  // gumdrop hills you can climb on
  for (let k = 0; k < 7; k++) {
    const gx = x + rand(-22, 22), gz = z + rand(-20, 12), r = rand(1.6, 2.6);
    if (Math.hypot(gx - x + 5, gz - z - 26) < 6) continue;
    const g = W.m(new THREE.SphereGeometry(r, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2), std(colors[k % colors.length], 0.3), gx, 0, gz); g.scale.y = 0.8;
    W.c({ kind: 'cyl', x: gx, z: gz, r: r * 0.85, top: r * 0.8 });
  }
  // candy cane arches and the chocolate river
  for (let k = 0; k < 3; k++) {
    const cx = x - 15 + k * 15;
    const cane = W.m(new THREE.TorusGeometry(2.4, 0.25, 10, 24, Math.PI), std(0xffffff, 0.4), cx, 2.4, z - 8); void cane;
    for (const s of [-1, 1]) W.m(new THREE.CylinderGeometry(0.25, 0.25, 2.4, 10), std(0xff3a3a, 0.4), cx + s * 2.4, 1.2, z - 8);
  }
  const river = W.m(new THREE.PlaneGeometry(70, 5), std(0x6a3a1a, 0.2), x, 0.03, z - 22); river.rotation.x = -Math.PI / 2; river.castShadow = false;
  W.game('candy', () => collectGame(W, {
    title: '🍭 Candy Gobble', howTo: 'Run into the candies to gobble them up! Get 20 in 60 seconds.', unit: 'candies', seconds: 60, goal: 20, count: 7, color: 0xff7ad8,
    spot: () => new THREE.Vector3(x + rand(-26, 26), 0.9, z + rand(-18, 22)),
    make: () => { const g = new THREE.Group(); const c = colors[Math.floor(Math.random() * colors.length)]; const m = new THREE.Mesh(new THREE.SphereGeometry(0.35, 12, 10), glow(c, 0.4)); m.scale.x = 1.3; g.add(m); for (const s of [-1, 1]) { const tw = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.35, 8), glow(c, 0.4)); tw.rotation.z = s * Math.PI / 2; tw.position.x = s * 0.55; g.add(tw); } return g; },
  }));
}

// 2. Volcano Island: dodge the lava blobs
function buildVolcano(this: FunWorlds, x: number, z: number) {
  const W = this;
  const vx = x, vz = z - 24;
  W.m(new THREE.ConeGeometry(12, 14, 24, 1, true), std(0x3a2a26, 0.95), vx, 7, vz);
  W.c({ kind: 'cyl', x: vx, z: vz, r: 9, top: 14, tall: true });
  const top = W.m(new THREE.CircleGeometry(2.4, 20), glow(0xff5a1a, 1.2), vx, 13.2, vz); top.rotation.x = -Math.PI / 2;
  const smoke: THREE.Mesh[] = [];
  for (let k = 0; k < 5; k++) { const s = W.m(new THREE.SphereGeometry(1.2, 10, 8), new THREE.MeshStandardMaterial({ color: 0x888888, transparent: true, opacity: 0.4 }), vx, 15 + k * 2, vz); s.castShadow = false; smoke.push(s); }
  W.addTicker((_dt, t) => smoke.forEach((s, k) => { s.position.y = 15 + ((t * 1.5 + k * 2) % 10); s.scale.setScalar(1 + ((t * 1.5 + k * 2) % 10) * 0.15); }));
  for (let k = 0; k < 14; k++) { const a = rand(0, Math.PI * 2), r = rand(16, 34); W.m(new THREE.DodecahedronGeometry(rand(0.6, 1.6)), std(0x2a2220), x + Math.cos(a) * r, 0.4, z + Math.sin(a) * r); }
  for (let k = 0; k < 4; k++) { const p = W.m(new THREE.CircleGeometry(rand(1.5, 2.5), 16), glow(0xff6a1a, 0.9), x + rand(-30, 30), 0.03, z + rand(-30, -14)); p.rotation.x = -Math.PI / 2; p.castShadow = false; }
  W.game('volcano', (cx, cz) => {
    let blobs: { ring: THREE.Mesh; blob: THREE.Mesh; at: number; x: number; z: number }[] = [];
    let next = 1;
    return {
      title: '🌋 Lava Dodge', howTo: 'Lava blobs fall where the red circles are. Keep moving and survive 40 seconds!', unit: '', seconds: 40, goal: 0, lives: 3,
      begin() { next = 0.8; },
      tick(dt) {
        const t = W.time; next -= dt;
        if (next <= 0) {
          next = Math.max(0.28, 0.85 - t * 0.014);
          const p = W.host.pos, near = Math.random() < 0.6;
          const bx = THREE.MathUtils.clamp(near ? p.x + rand(-3, 3) : cx + rand(-25, 25), cx - 30, cx + 30), bz = THREE.MathUtils.clamp(near ? p.z + rand(-3, 3) : cz + rand(-12, 28), cz - 12, cz + 32);
          const ring = W.m(new THREE.RingGeometry(1.0, 1.4, 24), new THREE.MeshBasicMaterial({ color: 0xff2a1a, transparent: true, opacity: 0.8, side: THREE.DoubleSide }), bx, 0.06, bz); ring.rotation.x = -Math.PI / 2;
          const blob = W.m(new THREE.SphereGeometry(0.7, 12, 10), glow(0xff6a1a, 1.2), bx, 14, bz);
          blobs.push({ ring, blob, at: t + 1.1, x: bx, z: bz });
        }
        for (const b of [...blobs]) {
          const left = b.at - t;
          b.blob.position.y = Math.max(0.5, left * 13);
          (b.ring.material as THREE.MeshBasicMaterial).opacity = 0.5 + Math.sin(t * 20) * 0.3;
          if (left <= 0) {
            const p = W.host.pos;
            if (Math.hypot(p.x - b.x, p.z - b.z) < 1.5 && p.y < 1.4) W.loseLife(new THREE.Vector3(b.x, 0.8, b.z));
            else W.host.sparkle(new THREE.Vector3(b.x, 0.5, b.z), 0xff8a2a, 8);
            b.ring.removeFromParent(); b.blob.removeFromParent(); blobs = blobs.filter((q) => q !== b);
          }
        }
      },
      cleanup() { for (const b of blobs) { b.ring.removeFromParent(); b.blob.removeFromParent(); } blobs = []; },
    };
  });
}

// 3. Moon Base: floaty jumps, catch the stars
function buildMoon(this: FunWorlds, x: number, z: number) {
  const W = this;
  for (let k = 0; k < 12; k++) { const cr = W.m(new THREE.TorusGeometry(rand(1.5, 3.5), 0.35, 8, 24), std(0x9a9aa8, 0.95), x + rand(-30, 30), 0.05, z + rand(-30, 18)); cr.rotation.x = -Math.PI / 2; cr.scale.z = 0.4; cr.castShadow = false; }
  // the rocket
  const rx = x + 14, rz = z - 14;
  W.m(new THREE.CylinderGeometry(1.4, 1.6, 8, 16), std(0xf4f4f4, 0.4), rx, 4, rz);
  W.m(new THREE.ConeGeometry(1.4, 3, 16), std(0xff4a4a, 0.4), rx, 9.5, rz);
  for (let k = 0; k < 3; k++) { const a = (k / 3) * Math.PI * 2; const fin = W.m(new THREE.BoxGeometry(0.2, 2.4, 1.4), std(0xff4a4a), rx + Math.cos(a) * 1.7, 1.2, rz + Math.sin(a) * 1.7); fin.rotation.y = -a; }
  W.m(new THREE.CircleGeometry(0.6, 16), glow(0x7ad8ff, 0.6), rx, 6, rz + 1.45);
  W.c({ kind: 'cyl', x: rx, z: rz, r: 1.6, top: 11, tall: true });
  // flag, moon rocks and planet Earth in the sky
  W.m(new THREE.CylinderGeometry(0.06, 0.06, 3, 6), std(0xdddddd), x - 10, 1.5, z - 6);
  W.m(new THREE.PlaneGeometry(1.4, 0.9), std(0x4a8aff, 0.6, { side: THREE.DoubleSide }), x - 9.3, 2.6, z - 6);
  for (let k = 0; k < 6; k++) { const bx = x + rand(-24, 24), bz = z + rand(-20, 10), s = rand(0.8, 1.6); W.m(new THREE.DodecahedronGeometry(s), std(0x8a8a94), bx, s * 0.5, bz); W.c({ kind: 'cyl', x: bx, z: bz, r: s * 0.8, top: s }); }
  const earth = W.m(new THREE.SphereGeometry(9, 24, 16), new THREE.MeshBasicMaterial({ color: 0x3a8aff }), x - 30, 45, z - 70); earth.castShadow = false;
  W.m(new THREE.SphereGeometry(9.2, 24, 16), new THREE.MeshBasicMaterial({ color: 0x6ad05a, transparent: true, opacity: 0.4 }), x - 30, 45, z - 70).castShadow = false;
  W.game('moon', () => collectGame(W, {
    title: '🌙 Star Hop', howTo: 'Gravity is low here, so you jump SUPER high! Jump up and grab 10 stars in 60 seconds.', unit: 'stars', seconds: 60, goal: 10, count: 5, color: 0xfff27a,
    spot: () => new THREE.Vector3(x + rand(-22, 22), rand(2.5, 4.8), z + rand(-16, 20)),
    make: () => { const s = new THREE.Mesh(new THREE.OctahedronGeometry(0.5), glow(0xfff27a, 1)); s.scale.y = 1.3; return s; },
  }));
}

// 4. Cloud Kingdom: climb the clouds to the castle
const CLOUD_STEPS = 12, CLOUD_R = 5.2, CLOUD_TOP = CLOUD_STEPS + 1;
function buildClouds(this: FunWorlds, x: number, z: number) {
  const W = this;
  const cx = x, cz = z - 6;
  const fluff = std(0xffffff, 0.9);
  const da = 2 * Math.asin(3.4 / (2 * CLOUD_R));
  for (let k = 0; k < CLOUD_STEPS; k++) {
    const a = Math.PI / 2 + k * da, px = cx + Math.cos(a) * CLOUD_R, pz = cz + Math.sin(a) * CLOUD_R, top = k + 1;
    for (let j = 0; j < 4; j++) W.m(new THREE.SphereGeometry(0.9, 12, 10), fluff, px + Math.cos(j * 1.6) * 0.7, top - 0.35, pz + Math.sin(j * 1.6) * 0.7).scale.y = 0.6;
    W.c({ kind: 'cyl', x: px, z: pz, r: 1.5, top, bottom: top - 0.6 });
  }
  // the sky castle on a big cloud
  W.m(new THREE.CylinderGeometry(3.5, 3.0, 0.8, 24), fluff, cx, CLOUD_TOP - 0.4, cz);
  W.c({ kind: 'cyl', x: cx, z: cz, r: 3.5, top: CLOUD_TOP, bottom: CLOUD_TOP - 0.8 });
  const stone = std(0xf0e0ff, 0.6), roof = std(0x9a6aff, 0.5);
  for (const [tx, tz] of [[-2.4, -2.4], [2.4, -2.4], [-2.4, 2.4], [2.4, 2.4]]) {
    W.m(new THREE.CylinderGeometry(0.5, 0.55, 3, 12), stone, cx + tx, CLOUD_TOP + 1.5, cz + tz);
    W.m(new THREE.ConeGeometry(0.75, 1.4, 12), roof, cx + tx, CLOUD_TOP + 3.7, cz + tz);
    W.c({ kind: 'cyl', x: cx + tx, z: cz + tz, r: 0.55, top: CLOUD_TOP + 3, bottom: CLOUD_TOP - 0.1, tall: true });
  }
  const bell = W.m(new THREE.SphereGeometry(0.5, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.6), std(0xffd34a, 0.3, { metalness: 0.6 }), cx, CLOUD_TOP + 2.3, cz);
  W.m(new THREE.BoxGeometry(0.1, 1.6, 0.1), std(0x8a6a4a), cx, CLOUD_TOP + 3.1, cz);
  W.addTicker((_dt, t) => { bell.rotation.z = Math.sin(t * 2) * 0.2; });
  // fluffy clouds all around
  for (let k = 0; k < 20; k++) { const a = rand(0, Math.PI * 2), r = rand(20, 40); const c = W.m(new THREE.SphereGeometry(rand(1.5, 3), 12, 10), fluff, x + Math.cos(a) * r, rand(0, 6), z + Math.sin(a) * r); c.scale.y = 0.5; c.castShadow = false; }
  // rainbow arch
  const rb = [0xff4a4a, 0xff9a3a, 0xffe04a, 0x6ad05a, 0x4a9aff, 0x9a5aff];
  rb.forEach((c, k) => { const t = W.m(new THREE.TorusGeometry(14 - k * 0.6, 0.3, 8, 40, Math.PI), std(c, 0.6), x + 18, 0, z + 4); t.rotation.y = Math.PI / 2; t.castShadow = false; });
  W.game('clouds', () => ({
    title: '☁️ Cloud Climb', howTo: 'Jump from cloud to cloud, all the way up to the castle! Ring the golden bell at the top. You have 90 seconds.', unit: '', seconds: 90, goal: 1, finish: true,
    begin() {}, cleanup() {},
    tick() {
      const p = W.host.pos;
      if (Math.hypot(p.x - cx, p.z - cz) < 3.6 && p.y > CLOUD_TOP - 0.3) { W.host.sfx('bell'); W.done(true, `DING DONG! You climbed to the sky castle in ${W.time.toFixed(1)} seconds!`); }
    },
  }));
}

// 5. Rainbow Race: race three animals round the track
function buildRace(this: FunWorlds, x: number, z: number) {
  const W = this;
  const RX = 26, RZ = 18, cz = z - 4;
  const track = W.m(new THREE.RingGeometry(1, 1, 64), std(0xd8a26a), x, 0.02, cz); void track;
  // the track itself: an oval band in rainbow stripes
  const rb = [0xff4a4a, 0xff9a3a, 0xffe04a, 0x6ad05a, 0x4a9aff, 0x9a5aff];
  rb.forEach((c, k) => {
    const s = new THREE.Shape(), hole = new THREE.Path(), w0 = -3 + k, w1 = w0 + 1;
    s.absellipse(0, 0, RX + w1, RZ + w1, 0, Math.PI * 2, false, 0); hole.absellipse(0, 0, RX + w0, RZ + w0, 0, Math.PI * 2, true, 0); s.holes.push(hole);
    const m = W.m(new THREE.ShapeGeometry(s, 64), std(c, 0.7), x, 0.03 + k * 0.001, cz); m.rotation.x = -Math.PI / 2; m.castShadow = false;
  });
  const CP = 8, cps: THREE.Vector3[] = [];
  for (let k = 0; k < CP; k++) {
    const a = Math.PI / 2 + (k / CP) * Math.PI * 2, px = x + Math.cos(a) * RX, pz = cz + Math.sin(a) * RZ;
    cps.push(new THREE.Vector3(px, 0, pz));
    const arch = W.m(new THREE.TorusGeometry(3.3, 0.2, 8, 24, Math.PI), glow(k === 0 ? 0xffffff : 0xffd34a, 0.5), px, 0, pz);
    arch.rotation.y = Math.atan2(-Math.sin(a) * RX, Math.cos(a) * RZ) + Math.PI / 2;
    arch.name = 'cp' + k;
  }
  W.s('🏁 START / FINISH', x - 4.5, cz + RZ + 4.5, 2.4);
  // stands with cheering flags
  for (let k = 0; k < 10; k++) { const fx = x - 18 + k * 4; W.m(new THREE.ConeGeometry(0.5, 0.9, 3), std(rb[k % 6]), fx, 3.5, cz - RZ - 7).rotation.z = Math.PI / 2; W.m(new THREE.CylinderGeometry(0.05, 0.05, 3.6, 5), std(0xffffff), fx - 0.4, 1.8, cz - RZ - 7); }
  W.b(std(0x8a8a9a), x, cz - RZ - 9, 40, 3, 0, 1.2);
  W.game('race', () => {
    const species: Species[] = ['bunny', 'lion', 'unicorn'];
    const racers = species.map((sp, k) => ({ rig: W.animal(sp, 1), ang: Math.PI / 2, laps: 0, speed: W.host.runSpeed() * (0.8 + k * 0.06), done: 0, lane: -2 + k * 1.3 }));
    let next = 1, finished = 0, myPlace = 0;
    const place = (n: number) => ['1st', '2nd', '3rd', '4th'][n - 1];
    const hl = () => { for (let k = 0; k < CP; k++) { const a = W.root.getObjectByName('cp' + k) as THREE.Mesh | undefined; if (a) (a.material as THREE.MeshStandardMaterial).emissiveIntensity = k === next % CP ? 1.4 : 0.25; } };
    const pos = (ang: number, lane: number) => new THREE.Vector3(x + Math.cos(ang) * (RX + lane), 0, cz + Math.sin(ang) * (RZ + lane));
    return {
      title: '🏁 The Big Race', howTo: 'Run around the rainbow track through every glowing arch, in order. Beat the bunny, the lion and the unicorn!', unit: 'arches', seconds: 120, goal: CP, finish: true,
      begin() {
        W.host.pos.set(cps[0].x + 1.5, 0, cps[0].z - 0.5); W.host.setYaw(-Math.PI / 2);
        racers.forEach((r) => { const p = pos(r.ang, r.lane); r.rig.root.position.copy(p); r.rig.root.rotation.y = -Math.PI / 2; });
        hl();
      },
      tick(dt) {
        for (const r of racers) {
          if (r.done) { animateRig(r.rig, dt, { speed: 0, airborne: false, attack: null, attackT: 0, windup: 0 }); continue; }
          const rad = Math.hypot(Math.sin(r.ang) * RX, Math.cos(r.ang) * RZ);   // how fast the angle changes for this speed
          r.ang += (r.speed * dt) / Math.max(rad, 1);
          if (r.ang >= Math.PI / 2 + Math.PI * 2) { r.done = ++finished; r.ang = Math.PI / 2 + Math.PI * 2; }
          const p = pos(r.ang, r.lane), q = pos(r.ang + 0.05, r.lane);
          r.rig.root.position.copy(p); r.rig.root.rotation.y = Math.atan2(q.x - p.x, q.z - p.z);
          animateRig(r.rig, dt, { speed: r.speed, airborne: false, attack: null, attackT: 0, windup: 0 });
        }
        const cp = cps[next % CP];
        if (Math.hypot(W.host.pos.x - cp.x, W.host.pos.z - cp.z) < 4) {
          if (next === CP) {
            myPlace = finished + 1;
            W.done(myPlace === 1, myPlace === 1 ? `You WON the race! 1st place in ${W.time.toFixed(1)} seconds!` : `You came ${place(myPlace)}! Great running. Try again to beat everyone!`);
            return;
          }
          W.addScore(1, cp.clone().setY(2), 0xffd34a); next++; hl();
        }
      },
      cleanup() { for (const r of racers) { r.rig.root.removeFromParent(); } hl(); },
    };
  });
}

// 6. Soccer Field: score past the penguin goalie
function buildSoccer(this: FunWorlds, x: number, z: number) {
  const W = this;
  const white = std(0xffffff, 0.6);
  const line = (w: number, d: number, px: number, pz: number) => { const l = W.m(new THREE.PlaneGeometry(w, d), white, px, 0.03, pz); l.rotation.x = -Math.PI / 2; l.castShadow = false; };
  line(50, 0.2, x, z - 22); line(50, 0.2, x, z + 22); line(0.2, 44, x - 25, z); line(0.2, 44, x + 25, z); line(50, 0.2, x, z);
  const circ = W.m(new THREE.RingGeometry(5, 5.2, 40), white, x, 0.03, z); circ.rotation.x = -Math.PI / 2;
  const gz = z - 22;
  for (const s of [-1, 1]) { W.m(new THREE.CylinderGeometry(0.15, 0.15, 2.6, 8), white, x + s * 4, 1.3, gz); W.c({ kind: 'cyl', x: x + s * 4, z: gz, r: 0.2, top: 2.6, tall: true }); }
  W.m(new THREE.CylinderGeometry(0.15, 0.15, 8.3, 8), white, x, 2.6, gz).rotation.z = Math.PI / 2;
  const net = W.m(new THREE.PlaneGeometry(8, 2.6), new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.35, side: THREE.DoubleSide }), x, 1.3, gz - 1.5); void net;
  W.b(std(0xdddddd), x, gz - 1.6, 8.4, 0.2, 0, 2.6);
  for (let k = 0; k < 14; k++) W.m(new THREE.SphereGeometry(0.5, 8, 6), std([0xff4a4a, 0x4a8aff, 0xffe04a][k % 3]), x - 26 + k * 4, 0.5, z + 27);
  const ball = W.m(new THREE.IcosahedronGeometry(0.5, 1), std(0xffffff, 0.5), x, 0.5, z + 6); ball.name = 'ball';
  W.m(new THREE.IcosahedronGeometry(0.505, 0), new THREE.MeshStandardMaterial({ color: 0x222222, wireframe: true }), 0, 0, 0, ball);
  const goalie = W.animal('penguin' as Species, 1.2); goalie.root.position.set(x, 0, gz + 0.8);
  W.game('soccer', () => {
    const v = new THREE.Vector2(); let resetAt = 0;
    const reset = () => { ball.position.set(x + rand(-6, 6), 0.5, z + 4); v.set(0, 0); };
    return {
      title: '⚽ Goal!', howTo: 'Run into the ball to kick it. Score 5 goals past the penguin goalie in 90 seconds!', unit: 'goals', seconds: 90, goal: 5,
      begin() { reset(); },
      tick(dt, t) {
        const gx = x + Math.sin(t * 1.4) * 3.2; goalie.root.position.x = gx; goalie.root.rotation.y = 0;
        animateRig(goalie, dt, { speed: 2, airborne: false, attack: null, attackT: 0, windup: 0 });
        if (resetAt && W.time > resetAt) { resetAt = 0; reset(); }
        const p = W.host.pos, dx = ball.position.x - p.x, dz = ball.position.z - p.z, d = Math.hypot(dx, dz);
        if (d < 1.2 && p.y < 1.2) { const k = W.host.runSpeed() * 1.7; v.set((dx / d) * k, (dz / d) * k); W.host.sfx('hit'); }
        ball.position.x += v.x * dt; ball.position.z += v.y * dt; v.multiplyScalar(Math.pow(0.45, dt));
        ball.rotation.x += v.y * dt * 2; ball.rotation.z -= v.x * dt * 2;
        // bounce off the sides
        if (Math.abs(ball.position.x - x) > 25) { v.x *= -0.7; ball.position.x = x + Math.sign(ball.position.x - x) * 25; }
        if (ball.position.z > z + 22) { v.y *= -0.7; ball.position.z = z + 22; }
        // the goalie blocks
        if (Math.hypot(ball.position.x - gx, ball.position.z - (gz + 0.8)) < 1.3) { v.y = Math.abs(v.y) + 4; v.x += rand(-3, 3); W.host.sfx('boing'); }
        if (ball.position.z < gz) {
          if (Math.abs(ball.position.x - x) < 3.8 && !resetAt) { W.addScore(1, ball.position.clone().setY(1.5), 0xffffff); W.host.toast('⚽ GOOOAL!', 'gold', 1400); resetAt = W.time + 1.2; v.set(0, 0); }
          else if (!resetAt) { v.y = Math.abs(v.y) * 0.7; ball.position.z = gz; }
        }
      },
      cleanup() { reset(); },
    };
  });
}

// 7. Mole Meadow: bop the moles
function buildMoles(this: FunWorlds, x: number, z: number) {
  const W = this;
  const holes: THREE.Vector3[] = [];
  const moles: THREE.Group[] = [];
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
    const hx = x - 5 + c * 5, hz = z - 6 + r * 5;
    holes.push(new THREE.Vector3(hx, 0, hz));
    const hole = W.m(new THREE.CircleGeometry(0.9, 18), std(0x2a1a0a), hx, 0.03, hz); hole.rotation.x = -Math.PI / 2; hole.castShadow = false;
    const dirt = W.m(new THREE.TorusGeometry(1.0, 0.22, 6, 18), std(0x7a5030), hx, 0.05, hz); dirt.rotation.x = -Math.PI / 2;
    const mole = new THREE.Group(); mole.position.set(hx, -1, hz); W.root.add(mole);
    W.m(new THREE.SphereGeometry(0.55, 14, 10), std(0x7a5a40), 0, 0.45, 0, mole).scale.y = 1.2;
    W.m(new THREE.SphereGeometry(0.14, 8, 6), std(0xff8aa8), 0, 0.65, 0.5, mole);
    for (const s of [-1, 1]) W.m(new THREE.SphereGeometry(0.07, 6, 4), std(0x111111), s * 0.2, 0.85, 0.42, mole);
    W.m(new THREE.BoxGeometry(0.25, 0.14, 0.05), std(0xffffff), 0, 0.42, 0.53, mole);
    moles.push(mole);
  }
  // a farm feel: fence, flowers, a barn
  for (let k = 0; k < 40; k++) { const a = (k / 40) * Math.PI * 2; W.m(new THREE.BoxGeometry(0.15, 1, 0.15), std(0xffffff), x + Math.cos(a) * 20, 0.5, z + Math.sin(a) * 20); }
  for (let k = 0; k < 30; k++) W.m(new THREE.SphereGeometry(0.15, 6, 4), std([0xff6a8a, 0xffe04a, 0xffffff, 0xc87aff][k % 4]), x + rand(-30, 30), 0.2, z + rand(-30, 30));
  W.b(std(0xc0392b), x + 26, z - 18, 8, 6, 0, 4); W.m(new THREE.ConeGeometry(5.6, 2.4, 4), std(0x8a2a1f), x + 26, 5.2, z - 18).rotation.y = Math.PI / 4;
  W.game('moles', () => {
    const up = moles.map(() => ({ until: 0, gold: false, bopped: 0 }));
    let next = 0.5;
    return {
      title: '🐹 Bop the Moles', howTo: 'When a mole pops up, run onto its hole to bop it! Golden moles are worth 3. Get 15 in 40 seconds.', unit: 'bops', seconds: 40, goal: 15,
      begin() {},
      tick(dt) {
        const t = W.time; next -= dt;
        if (next <= 0) {
          next = Math.max(0.45, 1.1 - t * 0.015);
          const free = up.map((u, k) => (u.until < t && u.bopped < t ? k : -1)).filter((k) => k >= 0);
          if (free.length) { const k = free[Math.floor(Math.random() * free.length)]; up[k].until = t + Math.max(1.0, 1.8 - t * 0.02); up[k].gold = Math.random() < 0.12; (moles[k].children[0] as THREE.Mesh).material = std(up[k].gold ? 0xffd34a : 0x7a5a40, up[k].gold ? 0.3 : 0.8); }
        }
        moles.forEach((m, k) => {
          const u = up[k], isUp = u.until > t;
          m.position.y += ((isUp ? 0 : -1.3) - m.position.y) * Math.min(1, dt * 12);
          if (isUp && W.near(holes[k].clone().setY(0.6), 1.3, 2)) { u.until = 0; u.bopped = t + 0.6; W.addScore(u.gold ? 3 : 1, holes[k].clone().setY(1), u.gold ? 0xffd34a : 0xffffff); W.host.sfx('boing'); }
        });
      },
      cleanup() { moles.forEach((m) => { m.position.y = -1.3; }); },
    };
  });
}

// 8. Disco Island: dance-off with the arrow keys
function buildDisco(this: FunWorlds, x: number, z: number) {
  const W = this;
  const tiles: THREE.MeshStandardMaterial[] = [];
  const cols = [0xff4ad8, 0x4ad8ff, 0xffe04a, 0x7aff7a, 0xc87aff, 0xff8a3a];
  for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) {
    const m = glow(cols[(i + j + 20) % cols.length], 0.6); tiles.push(m);
    const t = W.m(new THREE.BoxGeometry(1.9, 0.1, 1.9), m, x + i * 2, 0.05, z - 4 + j * 2); t.castShadow = false;
  }
  const ball = W.m(new THREE.IcosahedronGeometry(1.6, 1), std(0xdddddd, 0.1, { metalness: 1, flatShading: true }), x, 9, z - 4);
  W.m(new THREE.CylinderGeometry(0.03, 0.03, 4, 4), std(0x888888), x, 11.8, z - 4);
  for (const s of [-1, 1]) { W.b(std(0x1a1a1a), x + s * 11, z - 4, 2.4, 2.4, 0, 3.6); for (const yy of [1, 2.5]) W.m(new THREE.CircleGeometry(0.7, 16), std(0x444444), x + s * 11 - s * 1.21, yy, z - 4).rotation.y = -s * Math.PI / 2; }
  const beams: THREE.Mesh[] = [];
  for (let k = 0; k < 6; k++) { const b = W.m(new THREE.ConeGeometry(1.2, 9, 12, 1, true), new THREE.MeshBasicMaterial({ color: cols[k], transparent: true, opacity: 0.18, side: THREE.DoubleSide, depthWrite: false }), x, 4.5, z - 4); b.castShadow = false; beams.push(b); }
  W.addTicker((_dt, t) => {
    ball.rotation.y = t * 0.8;
    tiles.forEach((m, k) => { m.color.setHex(cols[(k + Math.floor(t * 3)) % cols.length]); m.emissive.copy(m.color); });
    beams.forEach((b, k) => { b.rotation.z = Math.sin(t * 1.3 + k) * 0.6; b.rotation.x = Math.cos(t * 1.1 + k * 2) * 0.6; });
  });
  for (let k = 0; k < 18; k++) { const a = (k / 18) * Math.PI * 2; W.m(new THREE.CylinderGeometry(0.2, 0.25, 4, 8), glow(cols[k % 6], 0.4), x + Math.cos(a) * 26, 2, z + Math.sin(a) * 26); }
  W.game('disco', (cx, cz) => {
    const ARROWS: Record<string, string> = { ArrowUp: '⬆️', ArrowDown: '⬇️', ArrowLeft: '⬅️', ArrowRight: '➡️' };
    const keys = Object.keys(ARROWS);
    let want = '', shownAt = 0, moves = 0, answered = true;
    const box = document.createElement('div');
    box.style.cssText = 'position:fixed;top:30%;left:50%;transform:translate(-50%,-50%);z-index:31;font-size:96px;pointer-events:none;text-shadow:0 4px 18px rgba(0,0,0,0.5);text-align:center';
    const spot = new THREE.Vector3(cx, 0, cz - 4);
    const nextMove = () => { want = keys[Math.floor(Math.random() * 4)]; shownAt = W.time; answered = false; moves++; box.textContent = ARROWS[want]; box.style.color = '#fff'; };
    return {
      title: '🪩 Dance-off', howTo: 'Press the arrow key that shows up, quick! Get 14 of 20 dance moves right.', unit: 'moves', seconds: 60, goal: 14, finish: true,
      begin() { document.body.append(box); W.host.pos.set(spot.x, 0, spot.z); },
      tick(_dt, t) {
        W.host.pos.x = spot.x; W.host.pos.z = spot.z;   // you're dancing on the spot
        if (answered || W.time - shownAt > 1.3) {
          if (!answered) { box.textContent = '❌'; W.host.sfx('miss'); answered = true; shownAt = W.time - 0.9; return; }
          if (W.time - shownAt > (moves ? 1.5 : 0)) {
            if (moves >= 20) { const s = (W as unknown as { score: number }).score; W.done(s >= 14, s >= 14 ? `What a dancer! ${s} out of 20 moves right!` : `You got ${s} out of 20. You need 14. Keep dancing and try again!`); box.remove(); return; }
            nextMove();
          }
        }
        W.host.setYaw(W.host.yaw() + Math.sin(t * 8) * 0.02);
      },
      key(code) {
        if (answered || !keys.includes(code)) return;
        answered = true; shownAt = W.time - 0.6;
        if (code === want) { W.addScore(1, W.host.pos.clone().setY(2.5), 0xff7ad8); box.textContent = '✨'; W.host.launch(5); W.host.setYaw(W.host.yaw() + Math.PI / 2); }
        else { box.textContent = '❌'; W.host.sfx('miss'); }
      },
      cleanup() { box.remove(); },
    };
  });
}

// 9. Snowball Fort: throw snowballs at the snowmen
function buildSnow(this: FunWorlds, x: number, z: number) {
  const W = this;
  const snow = std(0xf4f8ff, 0.7);
  // your fort (a low wall to stand behind) and the throwing line
  W.b(snow, x, z + 4, 10, 1, 0, 1.0);
  const line = W.m(new THREE.PlaneGeometry(10, 0.2), std(0x4a8aff), x, 0.03, z + 2.6); line.rotation.x = -Math.PI / 2;
  // the snowmen's forts
  const spots: THREE.Vector3[] = [];
  for (let k = 0; k < 6; k++) {
    const sx = x - 12 + (k % 3) * 12 + (k > 2 ? 6 : 0), sz = z - 10 - (k > 2 ? 9 : 0);
    W.b(snow, sx, sz + 1.2, 3.4, 0.8, 0, 1.0);
    spots.push(new THREE.Vector3(sx, 0, sz));
  }
  for (let k = 0; k < 16; k++) { const a = rand(0, Math.PI * 2), r = rand(22, 36), tx = x + Math.cos(a) * r, tz = z + Math.sin(a) * r; W.m(new THREE.ConeGeometry(1.6, 4.5, 8), std(0x2a6a3a), tx, 2.6, tz); W.m(new THREE.ConeGeometry(1.0, 1.2, 8), snow, tx, 4.6, tz); W.c({ kind: 'cyl', x: tx, z: tz, r: 0.6, top: 5, tall: true }); }
  const snowman = () => {
    const g = new THREE.Group();
    W.m(new THREE.SphereGeometry(0.7, 12, 10), snow, 0, 0.6, 0, g); W.m(new THREE.SphereGeometry(0.5, 12, 10), snow, 0, 1.5, 0, g); W.m(new THREE.SphereGeometry(0.36, 12, 10), snow, 0, 2.2, 0, g);
    W.m(new THREE.ConeGeometry(0.08, 0.4, 6), std(0xff8a2a), 0, 2.2, 0.45, g).rotation.x = Math.PI / 2;
    for (const s of [-1, 1]) W.m(new THREE.SphereGeometry(0.05, 6, 4), std(0x111111), s * 0.13, 2.32, 0.31, g);
    W.m(new THREE.CylinderGeometry(0.3, 0.3, 0.4, 12), std(0x222222), 0, 2.6, 0, g);
    return g;
  };
  W.game('snow', () => {
    const men = spots.map((p) => { const g = snowman(); g.position.set(p.x, -3, p.z); W.root.add(g); return { g, until: 0, hitAt: 0 }; });
    let balls: { m: THREE.Mesh; v: THREE.Vector3 }[] = [];
    let next = 0.4, lastThrow = -1;
    return {
      title: '❄️ Snowball Toss', howTo: 'Snowmen pop up behind their forts. Face one and press 1 or 2 to throw a snowball! Hit 10 in 45 seconds.', unit: 'hits', seconds: 45, goal: 10,
      begin() { W.host.pos.set(x, 0, z + 1.5); W.host.setYaw(Math.PI); },
      tick(dt) {
        const t = W.time; next -= dt;
        if (next <= 0) {
          next = Math.max(0.6, 1.4 - t * 0.015);
          const free = men.filter((m) => m.until < t && m.hitAt < t - 0.5);
          if (free.length) free[Math.floor(Math.random() * free.length)].until = t + 2.2;
        }
        for (const m of men) { const up = m.until > t; m.g.position.y += ((up ? 0 : -3) - m.g.position.y) * Math.min(1, dt * 8); }
        for (const b of [...balls]) {
          b.v.y -= 9 * dt; b.m.position.addScaledVector(b.v, dt);
          const hit = men.find((m) => m.until > t && Math.hypot(b.m.position.x - m.g.position.x, b.m.position.z - m.g.position.z) < 1.1 && b.m.position.y < m.g.position.y + 2.8);
          if (hit) { hit.until = 0; hit.hitAt = t; W.addScore(1, b.m.position.clone(), 0xffffff); }
          if (hit || b.m.position.y < 0) { if (!hit) W.host.sparkle(b.m.position.clone().setY(0.3), 0xffffff, 6); b.m.removeFromParent(); balls = balls.filter((q) => q !== b); }
        }
        void lastThrow;
      },
      attack() {
        if (W.time - lastThrow < 0.35) return true;
        lastThrow = W.time;
        const yaw = W.host.yaw(), m = W.m(new THREE.SphereGeometry(0.25, 10, 8), snow, W.host.pos.x + Math.sin(yaw) * 0.8, W.host.pos.y + 1.4, W.host.pos.z + Math.cos(yaw) * 0.8);
        balls.push({ m, v: new THREE.Vector3(Math.sin(yaw) * 20, 4.5, Math.cos(yaw) * 20) });
        W.host.sfx('jump');
        return true;
      },
      cleanup() { for (const m of men) m.g.removeFromParent(); for (const b of balls) b.m.removeFromParent(); balls = []; },
    };
  });
}

// 10. Splash Water Park: water slide, pool, geysers and rubber ducks
function buildWater(this: FunWorlds, x: number, z: number) {
  const W = this;
  const P = { x: x + 4, z: z - 8, hw: 10, hd: 7 };   // the big pool
  const water = new THREE.MeshStandardMaterial({ color: 0x3ab0e8, roughness: 0.1, transparent: true, opacity: 0.75 });
  const pool = W.m(new THREE.PlaneGeometry(P.hw * 2, P.hd * 2), water, P.x, 0.02, P.z); pool.rotation.x = -Math.PI / 2; pool.castShadow = false;
  const floor = W.m(new THREE.PlaneGeometry(P.hw * 2, P.hd * 2), std(0x2a8ac8), P.x, -0.7, P.z); floor.rotation.x = -Math.PI / 2;
  const edge = std(0xffffff, 0.5);
  for (const s of [-1, 1]) { W.m(new THREE.BoxGeometry(P.hw * 2 + 0.8, 0.2, 0.4), edge, P.x, 0.1, P.z + s * (P.hd + 0.2)); W.m(new THREE.BoxGeometry(0.4, 0.2, P.hd * 2), edge, P.x + s * (P.hw + 0.2), 0.1, P.z); }
  W.setWade((px, pz) => Math.abs(px - P.x) < P.hw - 0.3 && Math.abs(pz - P.z) < P.hd - 0.3);
  W.addTicker((_dt, t) => { water.color.setHSL(0.55, 0.75, 0.55 + Math.sin(t * 2) * 0.03); });
  // the giant twisty water slide: stairs up a tower, then a tube down into the pool
  const TX = x - 14, TZ = z - 14, TH = 7.2;
  const tower = std(0xffcc44, 0.5);
  W.b(tower, TX, TZ, 3, 3, TH - 0.4, TH);
  for (const [lx, lz] of [[-1.3, -1.3], [1.3, -1.3], [-1.3, 1.3], [1.3, 1.3]]) W.m(new THREE.CylinderGeometry(0.15, 0.15, TH, 8), tower, TX + lx, TH / 2, TZ + lz);
  const steps = Math.round(TH / 0.3);
  for (let k = 0; k < steps; k++) { const h = (k + 1) * 0.3; const sz = TZ + 1.5 + (steps - k - 0.5) * 0.7; W.b(std(0xff7a4a, 0.6), TX - 0.6, sz, 1.6, 0.7, 0, h); }
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(TX + 1.5, TH + 0.3, TZ), new THREE.Vector3(TX + 6, TH - 1, TZ - 3), new THREE.Vector3(TX + 10, TH - 2.5, TZ + 1),
    new THREE.Vector3(TX + 7, TH - 4, TZ + 5), new THREE.Vector3(TX + 11, TH - 5.5, TZ + 7), new THREE.Vector3(P.x - 6, 1.2, P.z - 1), new THREE.Vector3(P.x - 3, 0.1, P.z),
  ]);
  const tube = W.m(new THREE.TubeGeometry(curve, 80, 0.9, 12, false), new THREE.MeshStandardMaterial({ color: 0x4ad8ff, roughness: 0.3, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false }), 0, 0, 0); tube.castShadow = false;
  W.s('🛝 Mega Splash Slide', TX - 3, TZ + 3, 2.4, Math.PI / 2);
  const ride = () => {
    const pts = curve.getPoints(24).map((p) => p.clone().setY(p.y - 0.5));
    pts.push(new THREE.Vector3(P.x - 1, -0.6, P.z));
    const times = pts.map((_p, k) => k * 0.13);
    W.host.ride(pts, times); W.host.sfx('jump');
    setTimeout(() => { W.host.sfx('splash'); W.host.toast('💦 SPLAAASH!', 'good', 1400); W.host.sparkle(new THREE.Vector3(P.x - 1, 0.5, P.z), 0x7ad8ff, 30); }, times[times.length - 1] * 1000);
  };
  W.addAction({ x: TX, z: TZ, r: 2.2, y: TH, label: () => '🛝 Go down the water slide!', fn: ride });
  // splash pad geysers that throw you up in the air
  const gey: { x: number; z: number; m: THREE.Mesh }[] = [];
  for (let k = 0; k < 4; k++) {
    const gx = x + 16 + (k % 2) * 4, gz = z + 4 + Math.floor(k / 2) * 4;
    W.m(new THREE.CylinderGeometry(0.6, 0.6, 0.1, 16), std(0x88aacc), gx, 0.05, gz);
    const jet = W.m(new THREE.CylinderGeometry(0.25, 0.5, 4, 10, 1, true), new THREE.MeshStandardMaterial({ color: 0xbfe8ff, transparent: true, opacity: 0.6, side: THREE.DoubleSide }), gx, 2, gz); jet.castShadow = false;
    gey.push({ x: gx, z: gz, m: jet });
  }
  W.addTicker((_dt, t) => gey.forEach((g, k) => {
    const on = Math.sin(t * 1.6 + k * 1.7) > 0.2;
    g.m.visible = on; g.m.scale.y = 0.8 + Math.sin(t * 20 + k) * 0.1;
    const p = W.host.pos;
    if (on && Math.hypot(p.x - g.x, p.z - g.z) < 0.8 && p.y < 0.5 && W.host.grounded()) { W.host.launch(13); W.host.sfx('splash'); }
  }));
  // beach umbrellas, loungers and floaty rings
  for (let k = 0; k < 6; k++) {
    const ux = x - 26 + k * 5, uz = z + 14;
    W.m(new THREE.CylinderGeometry(0.06, 0.06, 2.6, 6), std(0xffffff), ux, 1.3, uz);
    W.m(new THREE.ConeGeometry(1.6, 0.7, 10), std([0xff4a4a, 0xffe04a, 0x4a9aff][k % 3]), ux, 2.7, uz);
    W.b(std(0xffffff), ux + 1.4, uz, 0.8, 2, 0, 0.4);
  }
  for (let k = 0; k < 4; k++) { const r = W.m(new THREE.TorusGeometry(0.6, 0.22, 10, 18), std([0xff6a8a, 0xffe04a, 0x7ad8ff, 0x9aff7a][k]), P.x + rand(-7, 7), 0.08, P.z + rand(-5, 5)); r.rotation.x = -Math.PI / 2; }
  W.game('water', () => collectGame(W, {
    title: '🦆 Duck Dash', howTo: 'Rubber ducks are floating in the pool! Wade in and grab 12 in 60 seconds. (Try the slide and the geysers too!)', unit: 'ducks', seconds: 60, goal: 12, count: 6, color: 0xffe04a,
    spot: () => new THREE.Vector3(P.x + rand(-P.hw + 1, P.hw - 1), 0.25, P.z + rand(-P.hd + 1, P.hd - 1)),
    make: () => { const g = new THREE.Group(); const y = std(0xffe04a, 0.4); const b = new THREE.Mesh(new THREE.SphereGeometry(0.35, 12, 10), y); b.scale.set(1, 0.8, 1.3); g.add(b); const hd = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 10), y); hd.position.set(0, 0.32, 0.25); g.add(hd); const bk = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.18, 8), std(0xff8a2a)); bk.rotation.x = Math.PI / 2; bk.position.set(0, 0.3, 0.5); g.add(bk); return g; },
  }));
}
