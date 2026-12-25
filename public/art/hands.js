// Hands on the stone. A mouse and up to three fingers become the same thing: points in slab units (y runs 0 to 1 up
// the screen, x is centred and measured in screen heights) that hover, press, move and let go.
// Touches are only listened to, never blocked, so the page always scrolls as it should.

const OWN = 'a, button, dialog, .label, .bar, .sun'; // things that answer to the hand themselves

export function createHands(view, on, signal) {
  const all = new Map();
  const at = (cx, cy) => [(cx - view.w / 2) / view.h, 1 - cy / view.h];
  const owned = (t) => !!t?.closest?.(OWN);
  const opt = { passive: true, signal };

  const place = (id, cx, cy, touch) => {
    const [x, y] = at(cx, cy);
    let h = all.get(id);
    if (!h) all.set(id, (h = { id, touch, x, y, px: x, py: y, sx: x, sy: y, cx, cy, down: false, held: 0, far: 0, gone: false }));
    if (h.down) h.far = Math.max(h.far, Math.hypot(cx - h.ox, cy - h.oy));
    Object.assign(h, { x, y, cx, cy, gone: false });
    return h;
  };
  const press = (h, target) => {
    if (owned(target)) return;
    Object.assign(h, { down: true, held: 0, far: 0, ox: h.cx, oy: h.cy, dragged: false });
    on('down', h);
  };
  const lift = (h, cancelled) => {
    if (!h.down) return;
    h.down = false;
    on(cancelled ? 'cancel' : h.far < 12 ? 'tap' : 'up', h);
  };

  // the mouse
  const mouse = (fn) => (e) => { if (e.pointerType === 'mouse') { on('any'); fn(e); } };
  addEventListener('pointermove', mouse((e) => place('mouse', e.clientX, e.clientY)), opt);
  addEventListener('pointerdown', mouse((e) => { if (e.button === 0) press(place('mouse', e.clientX, e.clientY), e.target); }), opt);
  addEventListener('pointerup', mouse((e) => lift(place('mouse', e.clientX, e.clientY))), opt);
  document.documentElement.addEventListener('pointerleave', () => { const h = all.get('mouse'); if (h) { lift(h, true); all.delete('mouse'); } }, opt);

  // fingers
  const touch = (fn) => (e) => { on('any'); for (const t of e.changedTouches) fn(t, e); };
  addEventListener('touchstart', touch((t, e) => { if (all.size < 4) press(place(t.identifier, t.clientX, t.clientY, true), e.target); }), opt);
  addEventListener('touchmove', touch((t) => { if (all.has(t.identifier)) place(t.identifier, t.clientX, t.clientY, true); }), opt);
  const end = (cancelled) => touch((t) => { const h = all.get(t.identifier); if (h) { lift(h, cancelled); h.gone = true; } });
  addEventListener('touchend', end(false), opt);
  addEventListener('touchcancel', end(true), opt);

  return {
    all,
    /** Call once a frame, after everyone has read the hands. */
    settle(dt) {
      for (const [id, h] of all) {
        if (h.down) h.held += dt;
        h.px = h.x; h.py = h.y;
        if (h.gone) all.delete(id);
      }
    },
  };
}
