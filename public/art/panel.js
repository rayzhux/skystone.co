// The controls around the artwork: the sun as a slider, the clock, and the still and "show me" buttons.
// Everything here is ordinary HTML that works from the keyboard; the canvas is told about it, not the other way round.
const $ = (s, p = document) => p.querySelector(s);
const $$ = (s, p = document) => [...p.querySelectorAll(s)];

export function bindPanel(art, signal) {
  const { ctx } = art, { sky, view } = ctx;
  const sun = $('[data-sun]'), tip = $('.sun-tip'), clock = $('[data-clock]'), tools = $('[data-tools]'), still = $('[data-still]');
  const times = $$('[data-clock-time], [data-time]'), phase = $('[data-clock-name]'), theme = $('meta[name="theme-color"]');
  const opt = { signal };
  const along = {};
  let grabbed = null, shown = '';

  // ------------------------------------------------------------ the sun
  const bodyUp = () => (sky.sun4[3] >= 0.5 ? 'sun' : 'moon');
  function place() {
    const b = (grabbed || bodyUp()) === 'sun' ? sky.sun4 : sky.moon4;
    const x = b[0] * view.h + view.w / 2, y = (1 - b[1]) * view.h;
    const over = art.zones[0].top + art.zones[0].height; // the first sheet's foot, where the next one starts
    const up = Math.max(0, Math.min(1, (over - y - 60) / 80));
    sun.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
    sun.style.setProperty('--r', `${(b[2] * view.h).toFixed(1)}px`);
    sun.style.opacity = up;
    sun.style.visibility = up > 0 ? 'visible' : 'hidden';
  }
  const pull = (e) => art.drag(sky.hourAtX((e.clientX - view.w / 2) / view.h, grabbed === 'sun'));
  sun.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    e.preventDefault();
    sun.focus({ preventScroll: true });
    grabbed = bodyUp();
    sun.setPointerCapture(e.pointerId);
    sun.classList.add('is-held', 'is-known');
    document.documentElement.classList.add('grabbing');
    pull(e);
  }, opt);
  sun.addEventListener('pointermove', (e) => { if (grabbed && sun.hasPointerCapture(e.pointerId)) pull(e); }, opt);
  const drop = () => {
    if (!grabbed) return;
    grabbed = null;
    art.drop();
    sun.classList.remove('is-held');
    document.documentElement.classList.remove('grabbing');
  };
  for (const k of ['pointerup', 'pointercancel', 'lostpointercapture']) sun.addEventListener(k, drop, opt);
  sun.addEventListener('keydown', (e) => {
    const by = { ArrowRight: 0.25, ArrowUp: 0.25, ArrowLeft: -0.25, ArrowDown: -0.25, PageUp: 2, PageDown: -2 }[e.key];
    if (by) art.nudge(by); else if (e.key === 'Home') art.home(); else return;
    sun.classList.add('is-known');
    e.preventDefault();
  }, opt);

  // ------------------------------------------------------------ the clock, and stillness
  clock.addEventListener('click', () => {
    if (art.shifted) art.home();
    else scrollTo({ top: 0, behavior: ctx.still ? 'auto' : 'smooth' });
  }, opt);
  still.addEventListener('click', () => { art.hold(!ctx.still); panel.sync(); }, opt);

  // ------------------------------------------------------------ the pieces
  for (const b of $$('[data-show]')) {
    b.addEventListener('click', () => {
      const z = art.zones.find((q) => q.name === b.dataset.show);
      z?.scene?.show?.(z);
      ctx.ask();
    }, opt);
  }

  const panel = {
    /** Called whenever the hour on the page changes. */
    hour() {
      const t = sky.clock();
      if (t !== shown) {
        shown = t;
        const name = sky.phase();
        times.forEach((el) => { el.textContent = t; });
        phase.textContent = name;
        sun.setAttribute('aria-valuenow', Math.round(sky.hour * 60) % 1440);
        sun.setAttribute('aria-valuetext', `${t}, ${name.toLowerCase()}`);
        tip.textContent = `Drag the ${bodyUp()}`;
      }
      const pale = art.zones.some((z) => z.name === 'pale' && z.top < 40 && z.bottom > 40);
      theme.content = getComputedStyle(art.root).getPropertyValue(pale ? '--paper' : '--c0').trim() || '#06214a';
    },
    frame: place,
    /** How far along a piece is, 0 to 1: shown by the dot on its label. */
    progress(name, p) {
      const v = Math.round(Math.min(1, Math.max(0, p)) * 40) / 40;
      if (along[name] === v) return;
      along[name] = v;
      $(`[data-scene="${name}"]`)?.style.setProperty('--p', v);
    },
    found(name) {
      $(`[data-scene="${name}"]`)?.classList.add('is-done');
      const i = $$('[data-show]').findIndex((b) => b.dataset.show === name);
      $$('[data-index] li')[i]?.classList.add('is-done');
    },
    sync() {
      sun.hidden = clock.hidden = tools.hidden = false;
      $$('[data-show]').forEach((b) => { b.hidden = false; });
      still.setAttribute('aria-pressed', String(ctx.still));
      panel.hour();
      place();
    },
  };
  return panel;
}
