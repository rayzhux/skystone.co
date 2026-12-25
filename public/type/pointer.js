// Where the hand is: mouse, pen or finger, read once per frame. Listening is always passive, so scrolling is never held up.
export class Pointer {
  constructor() {
    this.x = this.y = this.x0 = this.y0 = -9999; // now, and a frame ago
    this.nx = this.ny = -9999;
    this.vx = this.vy = 0;
    this.down = false;
    this.pressed = false; // went down this frame
    this.touch = false;
    this.moved = -1e9; // when it last moved, on the stage's clock, ms
    this.live = false;
    const put = (x, y) => {
      if (!this.live) { this.x = this.x0 = x; this.y = this.y0 = y; }
      this.nx = x; this.ny = y;
      this.live = this.fresh = true;
    };
    const o = { passive: true };
    addEventListener('pointermove', (e) => { if (e.pointerType !== 'touch') { this.touch = false; put(e.clientX, e.clientY); } }, o);
    addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch') { this.touch = true; this.live = false; }
      put(e.clientX, e.clientY);
      this.down = this.press = true;
    }, o);
    const up = () => { this.down = false; if (this.touch) this.live = false; };
    addEventListener('pointerup', up, o);
    addEventListener('touchend', up, o);
    addEventListener('touchmove', (e) => { const t = e.touches[0]; if (t) { this.touch = true; put(t.clientX, t.clientY); } }, o);
    document.documentElement.addEventListener('pointerleave', () => { this.live = false; this.down = false; }, o);
    addEventListener('blur', () => { this.live = false; this.down = false; });
  }

  frame(dt, now) {
    if (this.fresh) { this.moved = now; this.fresh = false; }
    this.x0 = this.x; this.y0 = this.y;
    this.x = this.nx; this.y = this.ny;
    const k = dt > 0 ? 1 / dt : 0;
    this.vx += ((this.x - this.x0) * k - this.vx) * 0.4;
    this.vy += ((this.y - this.y0) * k - this.vy) * 0.4;
    this.pressed = !!this.press;
    this.press = false;
    this.cursor = ''; // what the scenes would like it to look like
    /** Recently moved and on the page: the type should answer to it rather than to its own idling. */
    this.active = this.live && now - this.moved < 2600;
  }
}

/** Lets the pointer catch a line as it crosses it, pull it, and let go. Returns the pull in px when it is released, or 0. */
export function pluck(line, p, { max, now, x0 = 0, x1 = 1e9 }) {
  const g = line.grab;
  if (g || (p.live && !p.touch && p.x > x0 && p.x < x1 && Math.abs(p.y - line.at(p.x)) < 16)) p.cursor = 'grab';
  if (g) {
    const d = p.y - line.y, far = p.down ? max * 3.2 : max;
    if (!p.live || Math.abs(d) > far || p.x < x0 || p.x > x1 || (!p.down && now - p.moved > 420)) {
      line.grab = null;
      line.free = now + 260;
      return p.live || p.touch ? line.pulled || 0 : 0;
    }
    // stiffens as it stretches
    const pull = Math.sign(d) * far * 0.92 * Math.tanh(Math.abs(d) / (far * 0.92));
    line.pulled = pull;
    line.hold(p.x, pull);
    return 0;
  }
  if (!p.live || p.x < x0 || p.x > x1 || now < (line.free || 0)) return 0;
  const a = p.y0 - line.at(p.x0), b = p.y - line.at(p.x);
  if (a * b < 0 && Math.abs(p.y - p.y0) > 0.4 && Math.abs(a) < 400) line.grab = { at: now };
  else if (p.pressed && p.touch && Math.abs(b) < 70) {
    // a tap: phones scroll with the same finger, so the string is struck instead of pulled
    line.hit(p.x, (b > 0 ? -1 : 1) * max * 13, 0.06);
    line.free = now + 260;
    return (b > 0 ? -0.7 : 0.7) * max;
  } else if (p.pressed && Math.abs(b) < 26) line.grab = { at: now };
  return 0;
}
