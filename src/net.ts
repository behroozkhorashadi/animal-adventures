// 👥 Play together! Everyone who has the game open at the same time (on claude.ai, with the
// game shared with them) sees each other walking around as their animals, with name tags.
// To keep it kid-safe there is no free typing: only friendly emotes from a fixed list.
import * as THREE from 'three';
import { AnimalRig, buildPlayerAnimal, animateRig, disposeRig } from './animals';
import { PLAYER_ANIMALS, Species, skinById, defaultSkin, SKINS } from './config';

/** The only things players can "say" to each other. */
export const EMOTES = ['👋 Hi!', '😄 Hehe!', '❤️ Love it!', '🎉 Yay!', '🏃 Follow me!', '🎮 Let\'s play!', '😮 Wow!', '👀 Over here!'];

export interface LocalState { name: string; girl: boolean; species: Species; skin: string; x: number; y: number; z: number; yaw: number; speed: number; swim: boolean; region: string; invisible?: boolean;
  /** your Mom, Dad and Baby Pip, so the other player can see them too */
  family?: FamMember[];
  /** the middle of your house's main room (family at home is sent relative to it) */
  homeX?: number; homeZ?: number;
  /** which house you live in (so you show up next door to each other) */
  homeTier?: number;
  /** the front of their house next door, where their family hangs out */
  neighborFront?: { x: number; z: number };
  /** the time of day (0..1), so everyone playing has day and night together */
  timeOfDay?: number }
/** i: 0 Mom, 1 Dad, 2 Baby Pip. at: 0 = at home in the house, 1 = with you (your region), 2 = out in the world */
export interface FamMember { i: number; x: number; y: number; z: number; yaw: number; at: 0 | 1 | 2 }
const FAM_NAMES = ['Mom', 'Dad', 'Baby Pip'];
const FAM_SCALE = [1.05, 1.15, 0.6];
const FAM_SKIN = [0, 1, 0];
interface OtherFam { i: number; rig: AnimalRig; region: string; x: number; y: number; z: number; yaw: number; tx: number; ty: number; tz: number; tyaw: number; seen: boolean; home: boolean; speed: number }
interface RoomPeer { peer: string; isMe: boolean; sameTab?: boolean; presence: Readonly<Record<string, unknown>>; updatedAt: number }
interface Room {
  presence(patch: Record<string, unknown>): Promise<void>;
  peers(): readonly RoomPeer[];
  onPeers(h: (c: { peers: readonly RoomPeer[] }) => void, e?: (err: { code: string }) => void): () => void;
  connected(): boolean;
}
/** A coin present on its way to someone playing on another computer. */
/** a = coins, s = skins (as places in the SKINS list, to stay small) */
interface Gift { i: string; t: string; a: number; s: number[]; at: number; name: string }
/** Biggest present one gift can carry (keeps a bad message from handing out millions). */
const MAX_GIFT = 1000;
interface Other {
  name: string; species: Species;
  rig: AnimalRig; key: string; tag: THREE.Sprite; bubble: THREE.Sprite | null; bubbleUntil: number; lastEmoteAt: number;
  x: number; y: number; z: number; yaw: number; tx: number; ty: number; tz: number; tyaw: number; speed: number; swim: boolean; seenAt: number;
  /** hiding (pressed P to turn invisible) */
  hidden?: boolean;
  /** their family */
  fam: OtherFam[];
  /** their play-fight hearts (-1 = not in a play fight) */
  fightHP: number;
  /** the house they live in (-1 = not known) */
  homeTier: number;
  /** their time of day (-1 = not known) */
  td: number;
  girl: boolean; skin: string;
}

const num = (v: unknown, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const str = (v: unknown, max: number) => (typeof v === 'string' ? [...v].filter((ch) => { const c = ch.codePointAt(0) ?? 0; return c >= 32 && !(c >= 0x7f && c <= 0x9f) && !(c >= 0x200b && c <= 0x200f) && !(c >= 0x2028 && c <= 0x202e) && !(c >= 0x2060 && c <= 0x206f); }).join('').slice(0, max) : '');

function textSprite(text: string, bg: string, fg: string, w = 2.2) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 112;
  const g = c.getContext('2d')!;
  g.font = 'bold 54px Nunito, sans-serif';
  const tw = Math.min(496, g.measureText(text).width + 48);
  g.fillStyle = bg; g.beginPath(); g.roundRect(256 - tw / 2, 8, tw, 96, 40); g.fill();
  g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 256, 60, 480);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthTest: false }));
  s.scale.set(w, (w * 112) / 512, 1); s.renderOrder = 7;
  return s;
}

export class Multiplayer {
  room: Room | null = null;
  others = new Map<string, Other>();
  private sentAt = 0;
  private lastSent = '';
  private myEmote = { text: '', at: 0 };
  private myBubble: THREE.Sprite | null = null;
  private myBubbleUntil = 0;
  /** Called when the number of other players changes. */
  onCount?: (n: number) => void;
  onJoin?: (name: string) => void;
  /** Someone on another computer sent you coins. */
  onGift?: (from: string, amount: number, skins: string[]) => void;
  /** Your coins reached them (true), or couldn't and come back to you (false). */
  onGiftDone?: (to: string, amount: number, delivered: boolean, skins: number) => void;
  private gifts: Gift[] = [];
  private acks: string[] = [];
  private seenGifts = new Set<string>();
  /** asking someone to share their skins */
  private myAsk = { t: '', at: 0 };
  private seenAsks = new Map<string, number>();
  /** Someone on another computer is asking you to share your skins. */
  onAskSkins?: (from: string, peer: string) => void;
  /** Shared day and night */
  private myPeer = '';
  private timeReq: { v: number; at: number } | null = null;
  private timeReqAt = 0;
  onTimeChange?: (v: number) => void;
  /** You changed the time (Make it Day/Night, or slept): tell everyone. */
  setTime(v: number) { this.timeReq = { v: Math.round(v * 1000) / 1000, at: Date.now() }; this.timeReqAt = this.timeReq.at; this.lastSent = ''; }
  /** The time of day to follow: whoever has the "smallest" name tag of the room keeps the clock, the rest follow. null = you keep it. */
  clockTime(): number | null {
    let best: Other | null = null, bestPeer = this.myPeer;
    for (const [peer, o] of this.others) if (o.td >= 0 && (!bestPeer || peer < bestPeer)) { best = o; bestPeer = peer; }
    return best ? best.td : null;
  }
  /** Play fights: asking, saying yes or no, stopping, and the hits you land. */
  private fightMsg = { t: '', at: 0, k: '' };
  private seenFight = new Map<string, number>();
  private hits: { i: string; t: string; d: number }[] = [];
  private seenHits = new Set<string>();
  /** your play-fight hearts, sent to everyone (-1 = not fighting) */
  myFightHP = -1;
  onFight?: (kind: 'ask' | 'yes' | 'no' | 'stop', from: string, peer: string) => void;
  onPlayHit?: (from: string, peer: string, dmg: number) => void;
  fightTo(peer: string, k: 'ask' | 'yes' | 'no' | 'stop'): boolean {
    if (!this.room || !this.others.has(peer)) return false;
    if (k === 'ask' || k === 'yes') this.hits = [];   // old hits from a last fight don't count
    this.fightMsg = { t: peer, at: Date.now(), k }; this.lastSent = '';
    return true;
  }
  playHit(peer: string, d: number) {
    this.hits = [...this.hits, { i: Math.random().toString(36).slice(2, 10), t: peer, d: Math.max(1, Math.min(30, Math.round(d))) }].slice(-6);
    this.lastSent = '';
  }
  /** Ask someone playing right now to send you their skins. */
  askSkins(peer: string): boolean {
    if (!this.room || !this.others.has(peer)) return false;
    this.myAsk = { t: peer, at: Date.now() }; this.lastSent = '';
    return true;
  }

  constructor(private scene: THREE.Scene) {
    const w = window as unknown as { claude?: { use?: (n: string) => Promise<unknown> } };
    if (!w.claude?.use) return;
    void w.claude.use('room').then((r) => {
      if (!r) return;
      this.room = r as Room;
      this.room.onPeers(() => this.sync(), () => { this.room = null; this.clearAll(); this.onCount?.(0); });
    }).catch(() => { /* playing alone is fine */ });
  }
  get online() { return !!this.room; }
  /** Everyone else playing right now (on any computer), for the Send coins list. */
  players(): { peer: string; name: string; species: Species }[] {
    return [...this.others.entries()].map(([peer, o]) => ({ peer, name: o.name, species: o.species }));
  }
  /** Send coins to someone playing right now. The caller has already taken them out of your wallet. */
  giveCoins(peer: string, amount: number): boolean {
    const o = this.others.get(peer);
    const a = Math.floor(amount);
    if (!this.room || !o || a < 1 || a > MAX_GIFT) return false;
    this.gifts = [...this.gifts, { i: Math.random().toString(36).slice(2, 10), t: peer, a, s: [], at: Date.now(), name: o.name }].slice(-5);
    this.lastSent = '';   // send right away
    return true;
  }
  /** Send copies of skins to someone playing right now (you keep yours). */
  giveSkins(peer: string, ids: string[]): boolean {
    const o = this.others.get(peer);
    const s = [...new Set(ids.map((id) => SKINS.findIndex((k) => k.id === id)).filter((n) => n >= 0))];
    if (!this.room || !o || !s.length) return false;
    this.gifts = [...this.gifts, { i: Math.random().toString(36).slice(2, 10), t: peer, a: 0, s, at: Date.now(), name: o.name }].slice(-5);
    this.lastSent = '';
    return true;
  }
  /** Say something (from the fixed list) above your head, for everyone to see. */
  emote(i: number, me: AnimalRig, now: number) {
    const text = EMOTES[i]; if (!text) return;
    this.myEmote = { text, at: Date.now() };
    this.lastSent = '';   // send right away
    this.showBubble(me, text, now, true);
  }
  private showBubble(rig: AnimalRig, text: string, now: number, mine: boolean, o?: Other) {
    const b = textSprite(text, 'rgba(255,255,255,0.95)', '#3a2a5a', 2.4);
    rig.root.add(b); b.position.set(0, rig.height + 1.05, 0);
    if (mine) { this.myBubble?.removeFromParent(); this.myBubble = b; this.myBubbleUntil = now + 4; }
    else if (o) { o.bubble?.removeFromParent(); o.bubble = b; o.bubbleUntil = now + 4; }
  }
  private clearAll() { for (const o of this.others.values()) this.removeOther(o); this.others.clear(); }
  private removeOther(o: Other) { o.rig.root.removeFromParent(); disposeRig(o.rig); for (const f of o.fam) { f.rig.root.removeFromParent(); disposeRig(f.rig); } o.fam = []; }
  /** Their family: make, move or remove Mom, Dad and Baby Pip to match what they sent. */
  private syncFamily(o: Other, raw: unknown, region: string) {
    const list = Array.isArray(raw) ? (raw as unknown[]).slice(0, 3) : [];
    for (const f of o.fam) f.seen = false;
    for (const r of list) {
      if (!Array.isArray(r)) continue;
      const i = Math.floor(num(r[0], -1)); if (i < 0 || i > 2) continue;
      const at = num(r[5]);
      let f = o.fam.find((q) => q.i === i);
      if (!f) {
        const skins = SKINS.filter((k) => k.species === o.species);
        const rig = buildPlayerAnimal(o.species, skins[Math.min(FAM_SKIN[i], skins.length - 1)] ?? skinById(o.skin)!, i !== 1);
        rig.root.scale.setScalar(FAM_SCALE[i]); rig.height *= FAM_SCALE[i];
        const tag = textSprite(`${o.name}'s ${FAM_NAMES[i]}`, 'rgba(120,60,90,0.8)', '#ffffff', 2.6);
        tag.position.set(0, rig.height / FAM_SCALE[i] + 0.4, 0); rig.root.add(tag);
        this.scene.add(rig.root);
        f = { i, rig, region: '', x: num(r[1]), y: num(r[2]), z: num(r[3]), yaw: num(r[4]), tx: 0, ty: 0, tz: 0, tyaw: 0, seen: true, home: false, speed: 0 };
        o.fam.push(f);
      }
      f.seen = true;
      f.home = at === 0;
      f.region = at === 0 ? 'myhouse' : at === 2 ? 'world' : region;
      f.tx = num(r[1], f.tx); f.ty = num(r[2], f.ty); f.tz = num(r[3], f.tz); f.tyaw = num(r[4], f.tyaw);
    }
    for (const f of o.fam.filter((q) => !q.seen)) { f.rig.root.removeFromParent(); disposeRig(f.rig); }
    o.fam = o.fam.filter((q) => q.seen);
  }
  /** Someone joined, left, or moved. */
  private sync() {
    if (!this.room) return;
    const seen = new Set<string>();
    let joinedName = '';
    const peers = this.room.peers();
    // only this window is "me": a brother or sister signed into the same account on another computer still counts as someone else
    const meTab = (p: RoomPeer) => (p.sameTab ?? p.isMe);
    const myPeer = peers.find(meTab)?.peer ?? '';
    this.myPeer = myPeer;
    for (const p of peers) {
      if (meTab(p)) continue;
      const pr = p.presence || {};
      if (pr.v !== 1) continue;   // not in the game yet
      seen.add(p.peer);
      // coins someone sent to this window
      const fromName = str(pr.n, 16) || 'A friend';
      if (myPeer && Array.isArray(pr.gf)) for (const g of pr.gf.slice(0, 5) as Record<string, unknown>[]) {
        const id = str(g?.i, 12), a = Math.floor(num(g?.a));
        const skins = Array.isArray(g?.s) ? [...new Set((g.s as unknown[]).slice(0, SKINS.length).map((n) => (Number.isInteger(n) ? SKINS[n as number]?.id : undefined)).filter((x): x is string => !!x))] : [];
        if (!id || g?.t !== myPeer || this.seenGifts.has(id) || a < 0 || a > MAX_GIFT || (a < 1 && !skins.length)) continue;
        this.seenGifts.add(id); this.acks = [...this.acks, id].slice(-10); this.lastSent = '';
        this.onGift?.(fromName, a, skins);
      }
      // they're asking this window to share skins (only once per ask, and only fresh ones)
      const sa = pr.sa as Record<string, unknown> | undefined, sat = num(sa?.at);
      if (myPeer && sa?.t === myPeer && sat && sat !== this.seenAsks.get(p.peer)) {
        const first = !this.seenAsks.has(p.peer);
        this.seenAsks.set(p.peer, sat);
        if (!(first && Date.now() - sat > 60000)) this.onAskSkins?.(fromName, p.peer);
      }
      // play fights aimed at this window
      const pf = pr.pf as Record<string, unknown> | undefined, pfat = num(pf?.at), pfk = str(pf?.k, 6);
      if (myPeer && pf?.t === myPeer && pfat && pfat !== this.seenFight.get(p.peer) && ['ask', 'yes', 'no', 'stop'].includes(pfk)) {
        const first = !this.seenFight.has(p.peer);
        this.seenFight.set(p.peer, pfat);
        if (!(first && Date.now() - pfat > 60000)) this.onFight?.(pfk as 'ask', fromName, p.peer);
      }
      if (myPeer && Array.isArray(pr.ph)) for (const h of (pr.ph as Record<string, unknown>[]).slice(0, 6)) {
        const id = str(h?.i, 12), d = Math.round(num(h?.d));
        if (!id || h?.t !== myPeer || this.seenHits.has(id) || d < 1 || d > 30) continue;
        this.seenHits.add(id);
        this.onPlayHit?.(fromName, p.peer, d);
      }
      // they got coins we sent
      if (Array.isArray(pr.ak)) {
        const got = this.gifts.filter((g) => g.t === p.peer && (pr.ak as unknown[]).includes(g.i));
        if (got.length) { this.gifts = this.gifts.filter((g) => !got.includes(g)); this.lastSent = ''; for (const g of got) this.onGiftDone?.(g.name, g.a, true, g.s.length); }
      }
      let sp = str(pr.sp, 20) as Species;
      if (!PLAYER_ANIMALS[sp]) sp = 'bunny';
      let skin = str(pr.sk, 40);
      if (skinById(skin)?.species !== sp) skin = defaultSkin(sp);
      const girl = pr.g === true;
      const name = str(pr.n, 16) || 'Friend';
      const key = `${sp}|${skin}|${girl}|${name}`;
      let o = this.others.get(p.peer);
      if (o && o.key !== key) { this.removeOther(o); this.others.delete(p.peer); o = undefined; }
      if (!o) {
        const rig = buildPlayerAnimal(sp, skinById(skin)!, girl);
        const tag = textSprite(`${PLAYER_ANIMALS[sp].icon} ${name}`, 'rgba(60,40,120,0.85)', '#ffffff', 2.4);
        tag.position.set(0, rig.height + 0.45, 0); rig.root.add(tag);
        this.scene.add(rig.root);
        o = { name, species: sp, girl, skin, fam: [], fightHP: -1, homeTier: -1, td: -1, rig, key, tag, bubble: null, bubbleUntil: 0, lastEmoteAt: 0, x: num(pr.x), y: num(pr.y), z: num(pr.z), yaw: num(pr.r), tx: 0, ty: 0, tz: 0, tyaw: 0, speed: 0, swim: false, seenAt: 0 };
        this.others.set(p.peer, o);
        joinedName = name;
      }
      o.name = name; o.species = sp;
      o.tx = num(pr.x, o.tx); o.ty = num(pr.y, o.ty); o.tz = num(pr.z, o.tz); o.tyaw = num(pr.r, o.tyaw);
      o.speed = Math.max(0, Math.min(20, num(pr.m))); o.swim = pr.w === true; o.hidden = pr.iv === true;
      o.fightHP = Math.max(-1, Math.min(100, num(pr.fh, -1)));
      o.homeTier = Number.isInteger(pr.ht) ? (pr.ht as number) : -1;
      const td = num(pr.td, -1); o.td = td >= 0 && td < 1 ? td : -1;
      // someone pressed Make it Day/Night (or slept): everyone changes together
      const tq = pr.tq as Record<string, unknown> | undefined, tqv = num(tq?.v, -1), tqa = num(tq?.at);
      if (tqv >= 0 && tqv < 1 && tqa > this.timeReqAt) { const fresh = this.timeReqAt > 0 || Date.now() - tqa < 60000; this.timeReqAt = tqa; if (fresh) this.onTimeChange?.(tqv); }
      o.rig.root.userData.region = str(pr.rg, 24);
      this.syncFamily(o, pr.fm, o.rig.root.userData.region as string);
      const et = num(pr.et);
      const etext = str(pr.e, 24);
      if (et && et !== o.lastEmoteAt && EMOTES.includes(etext)) { o.lastEmoteAt = et; o.rig.root.userData.pendingEmote = etext; }
    }
    for (const [k, o] of this.others) if (!seen.has(k)) { this.removeOther(o); this.others.delete(k); }
    // they left before the coins arrived: give them back
    const lost = this.gifts.filter((g) => !seen.has(g.t));
    if (lost.length) { this.gifts = this.gifts.filter((g) => !lost.includes(g)); this.lastSent = ''; for (const g of lost) this.onGiftDone?.(g.name, g.a, false, g.s.length); }
    this.onCount?.(this.others.size);
    if (joinedName) this.onJoin?.(joinedName);
  }
  /** Every frame: tell everyone where you are (a few times a second), and move the others smoothly. */
  update(dt: number, now: number, me: LocalState, myRig: AnimalRig) {
    if (this.myBubble && now > this.myBubbleUntil) { this.myBubble.removeFromParent(); this.myBubble = null; }
    // nobody answered for 30 seconds: the coins come back
    const stale = this.gifts.filter((g) => Date.now() - g.at > 30000);
    if (stale.length) { this.gifts = this.gifts.filter((g) => !stale.includes(g)); this.lastSent = ''; for (const g of stale) this.onGiftDone?.(g.name, g.a, false, g.s.length); }
    if (this.room) {
      const t = performance.now();
      if (t - this.sentAt > 110) {
        const r2 = (v: number) => Math.round(v * 100) / 100;
        const pres = { v: 1, n: me.name.slice(0, 16), g: me.girl, sp: me.species, sk: me.skin, x: r2(me.x), y: r2(me.y), z: r2(me.z), r: r2(me.yaw), m: r2(me.speed), w: me.swim, rg: me.region, iv: !!me.invisible, fm: (me.family ?? []).slice(0, 3).map((f) => [f.i, r2(f.x), r2(f.y), r2(f.z), r2(f.yaw), f.at]), e: this.myEmote.text, et: this.myEmote.at, gf: this.gifts.map((g) => (g.s.length ? { i: g.i, t: g.t, a: g.a, s: g.s } : { i: g.i, t: g.t, a: g.a })), ak: this.acks, sa: this.myAsk.t ? this.myAsk : undefined, pf: this.fightMsg.t ? this.fightMsg : undefined, ph: this.hits, fh: this.myFightHP, ht: me.homeTier ?? -1, td: me.timeOfDay !== undefined ? Math.round(me.timeOfDay * 1000) / 1000 : undefined, tq: this.timeReq ?? undefined };
        const s = JSON.stringify(pres);
        if (s !== this.lastSent) { this.lastSent = s; this.sentAt = t; void this.room.presence(pres).catch(() => { /* try again next time */ }); }
      }
    }
    for (const o of this.others.values()) {
      // their family (the ones at home stay in their own house; ones following them walk along outside)
      for (const f of o.fam) {
        let tx = f.tx, tz = f.tz, tyaw = f.tyaw;
        // at home: they hang out in front of their house next door
        const nf = me.neighborFront;
        if (f.home && nf) { tx = nf.x + (f.i - 1) * 1.4; tz = nf.z + (f.i === 2 ? 0.6 : 0); tyaw = 0; }
        const fs = (f.home ? !!nf && me.region === 'world' : f.region === me.region) && Math.hypot(tx - me.x, tz - me.z) < 160 && !(o.hidden && !f.home);
        f.rig.root.visible = fs;
        if (!fs) { f.x = tx; f.y = f.ty; f.z = tz; f.yaw = tyaw; continue; }
        const k = Math.min(1, dt * 8);
        if (Math.hypot(tx - f.x, tz - f.z) > 12) { f.x = tx; f.z = tz; f.y = f.ty; }
        const ox = f.x, oz = f.z;
        f.x += (tx - f.x) * k; f.y += (f.ty - f.y) * k; f.z += (tz - f.z) * k;
        let fy = tyaw - f.yaw; while (fy > Math.PI) fy -= Math.PI * 2; while (fy < -Math.PI) fy += Math.PI * 2; f.yaw += fy * k;
        f.speed = f.speed * 0.85 + (Math.hypot(f.x - ox, f.z - oz) / Math.max(dt, 0.001)) * 0.15;
        f.rig.root.position.set(f.x, f.y, f.z); f.rig.root.rotation.y = f.yaw;
        animateRig(f.rig, dt, { speed: f.speed < 0.3 ? 0 : f.speed, airborne: false, attack: null, attackT: 0, windup: 0 });
      }
      // only show players who are in the same place as you (the world, the zoo, the play room…)
      // inside your house it's just you and your family: everyone has their own house
      const same = me.region !== 'myhouse' && o.rig.root.userData.region === me.region && Math.hypot(o.tx - me.x, o.tz - me.z) < 160;
      o.rig.root.visible = same && !o.hidden;
      if (!same) { o.x = o.tx; o.y = o.ty; o.z = o.tz; continue; }
      const k = Math.min(1, dt * 10);
      if (Math.hypot(o.tx - o.x, o.tz - o.z) > 12) { o.x = o.tx; o.y = o.ty; o.z = o.tz; }
      o.x += (o.tx - o.x) * k; o.y += (o.ty - o.y) * k; o.z += (o.tz - o.z) * k;
      let dy = o.tyaw - o.yaw; while (dy > Math.PI) dy -= Math.PI * 2; while (dy < -Math.PI) dy += Math.PI * 2; o.yaw += dy * k;
      o.rig.root.position.set(o.x, o.y, o.z); o.rig.root.rotation.y = o.yaw;
      animateRig(o.rig, dt, { speed: o.speed, airborne: false, attack: null, attackT: 0, windup: 0 });
      if (o.swim && o.rig.kind !== 'sea') { o.rig.body.rotation.x = 1.25; o.rig.body.position.y = 0.15; }
      const bub = o.rig.body.getObjectByName('bubble'); if (bub) bub.visible = !o.swim;
      const pe = o.rig.root.userData.pendingEmote as string | undefined;
      if (pe) { o.rig.root.userData.pendingEmote = undefined; this.showBubble(o.rig, pe, now, false, o); }
      if (o.bubble && now > o.bubbleUntil) { o.bubble.removeFromParent(); o.bubble = null; }
    }
    void myRig;
  }
}
