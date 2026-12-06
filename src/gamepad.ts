// Play with a video game controller (Xbox, PlayStation, Switch Pro and most USB/Bluetooth pads).
// The buttons press the same keys as the keyboard, so everything that works with keys works with a controller.
// In menus: the stick or D-pad moves between buttons, A presses one, B closes the menu.

/** Standard-layout button number → the keyboard key it presses while playing. */
export const PAD_KEYS: Record<number, string> = {
  0: 'Space',    // A (✕): jump (hold to dive when swimming)
  1: 'Digit1',   // B (○): scratch
  2: 'KeyA',     // X (□): use / open / talk
  3: 'Digit2',   // Y (△): bite
  4: 'Digit3',   // LB (L1): special move
  5: 'Digit0',   // RB (R1): jump attack
  6: 'KeyE',     // LT (L2): eat
  7: 'KeyZ',     // RT (R2): swim up
  8: 'KeyB',     // View / Select / Share: bag
  9: 'Escape',   // Menu / Start / Options: pause
  10: 'KeyP',    // left stick press: pet
  11: 'KeyC',    // right stick press: camera behind you
  12: 'ArrowUp', 13: 'ArrowDown', 14: 'ArrowLeft', 15: 'ArrowRight', // D-pad: walk
};

export interface PadHost {
  /** Is a menu (or the start screen) showing, so the controller should move between buttons? */
  inMenu(): boolean;
  /** The element holding the menu's buttons. */
  menuRoot(): HTMLElement | null;
  /** Analog walking (x right, y forward), -1..1. */
  setMove(x: number, y: number): void;
  /** Turn the camera. */
  look(dx: number, dy: number): void;
  connected(name: string): void;
}

const DEAD = 0.22;
const dz = (v: number) => (Math.abs(v) < DEAD ? 0 : (v - Math.sign(v) * DEAD) / (1 - DEAD));

export class GamePad {
  active = false;
  private prev: boolean[] = [];
  private held = new Set<string>();
  private navDir = '';
  private navAt = 0;
  constructor(private host: PadHost) {
    window.addEventListener('gamepadconnected', (e) => { this.active = true; host.connected((e as GamepadEvent).gamepad.id); });
    window.addEventListener('gamepaddisconnected', () => { this.release(); this.active = !!this.pad(); });
  }
  private pad(): Gamepad | null {
    const list = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const g of list) if (g && g.connected) return g;
    return null;
  }
  private key(type: 'keydown' | 'keyup', code: string) {
    window.dispatchEvent(new KeyboardEvent(type, { code, key: code === 'Escape' ? 'Escape' : code, bubbles: true, cancelable: true }));
  }
  private release() {
    for (const c of this.held) this.key('keyup', c);
    this.held.clear(); this.prev = [];
    this.host.setMove(0, 0);
  }

  /** Call once per frame. */
  update(dt: number, time: number) {
    const g = this.pad();
    if (!g) { if (this.held.size) this.release(); return; }
    this.active = true;
    const down = g.buttons.map((b) => b.pressed || b.value > 0.5);
    const edge = (i: number) => down[i] && !this.prev[i];
    const lx = dz(g.axes[0] ?? 0), ly = dz(g.axes[1] ?? 0), rx = dz(g.axes[2] ?? 0), ry = dz(g.axes[3] ?? 0);

    if (this.host.inMenu()) {
      if (this.held.size) { for (const c of this.held) this.key('keyup', c); this.held.clear(); }
      this.host.setMove(0, 0);
      // move between buttons with the D-pad or the left stick (holding it keeps moving)
      let dir = down[12] ? 'up' : down[13] ? 'down' : down[14] ? 'left' : down[15] ? 'right' : '';
      if (!dir && Math.hypot(lx, ly) > 0.5) dir = Math.abs(lx) > Math.abs(ly) ? (lx > 0 ? 'right' : 'left') : (ly > 0 ? 'down' : 'up');
      if (dir && (dir !== this.navDir || time - this.navAt > 0.28)) { this.navigate(dir); this.navAt = time + (dir !== this.navDir ? 0.2 : 0); }
      this.navDir = dir;
      if (edge(0)) this.press();
      if (edge(1) || edge(9)) this.key('keydown', 'Escape');
      // the right stick scrolls long menus
      const root = this.host.menuRoot();
      if (root && Math.abs(ry) > 0) { const sc = scrollParent(document.activeElement as HTMLElement) ?? root.querySelector('.modal-body') ?? root; (sc as HTMLElement).scrollTop += ry * dt * 700; }
    } else {
      this.navDir = '';
      for (const [n, code] of Object.entries(PAD_KEYS)) {
        const i = +n;
        if (down[i] && !this.prev[i]) { this.held.add(code); this.key('keydown', code); }
        else if (!down[i] && this.prev[i] && this.held.has(code)) { this.held.delete(code); this.key('keyup', code); }
      }
      this.host.setMove(lx, -ly);
      if (rx || ry) this.host.look(rx * dt * 2.6, ry * dt * 1.6);
    }
    this.prev = down;
  }

  private focusables(): HTMLElement[] {
    const root = this.host.menuRoot();
    if (!root) return [];
    return Array.from(root.querySelectorAll<HTMLElement>('button, input, select, textarea, a[href], [tabindex="0"]')).filter((e) => {
      if ((e as HTMLButtonElement).disabled) return false;
      const r = e.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden';
    });
  }
  /** Spatial navigation: jump to the nearest button in that direction. */
  private navigate(dir: string) {
    const all = this.focusables();
    if (!all.length) return;
    const cur = document.activeElement as HTMLElement;
    if (!cur || !all.includes(cur)) { this.focus(all[0]); return; }
    const a = cur.getBoundingClientRect(), ax = a.left + a.width / 2, ay = a.top + a.height / 2;
    const [vx, vy] = dir === 'up' ? [0, -1] : dir === 'down' ? [0, 1] : dir === 'left' ? [-1, 0] : [1, 0];
    let best: HTMLElement | null = null, bestScore = Infinity;
    for (const e of all) {
      if (e === cur) continue;
      const b = e.getBoundingClientRect(), dx = b.left + b.width / 2 - ax, dy = b.top + b.height / 2 - ay;
      const along = dx * vx + dy * vy, side = Math.abs(dx * vy - dy * vx);
      if (along < 4) continue;
      const score = along + side * 2.5;
      if (score < bestScore) { bestScore = score; best = e; }
    }
    if (best) this.focus(best);
  }
  private focus(e: HTMLElement) {
    document.querySelectorAll('.pad-focus').forEach((o) => o.classList.remove('pad-focus'));
    e.classList.add('pad-focus');
    e.focus({ preventScroll: true });
    e.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  private press() {
    const cur = document.activeElement as HTMLElement;
    const all = this.focusables();
    if (!cur || !all.includes(cur)) { if (all.length) this.focus(all[0]); return; }
    cur.click();
    // the menu may have been rebuilt: keep a button focused so A keeps working
    setTimeout(() => { if (this.host.inMenu() && !this.focusables().includes(document.activeElement as HTMLElement)) { const f = this.focusables(); if (f.length) this.focus(f[0]); } }, 60);
  }
}

function scrollParent(e: HTMLElement | null): HTMLElement | null {
  while (e && e !== document.body) {
    const s = getComputedStyle(e);
    if (/(auto|scroll)/.test(s.overflowY) && e.scrollHeight > e.clientHeight) return e;
    e = e.parentElement;
  }
  return null;
}
