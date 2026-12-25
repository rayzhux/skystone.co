// What every page and both editions share: the menu, going places, the sky's sentence, office hours and the email.
import { Wipe } from './type/wipe.js';
import { here, palette, clock, describe } from './type/daylight.js';
import { css } from './type/math.js';
import { widthOf } from './type/glyphs.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const root = document.documentElement;
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const live = () => !!window.__skystone?.live;

// ---------------------------------------------------------------- the menu, on small screens
const nav = $('[data-nav]'), menuButton = $('.nav-menu');
/** Sets every word of the menu as wide as the window: the sum behind tools/font/fit.mjs, for whatever window this is. */
function fill() {
  const links = $$('.nav-links a', nav), W = innerWidth, size = (((innerHeight - nav.offsetHeight) / links.length) * 0.66) / 0.7;
  for (const a of links) {
    const word = [...a.textContent.trim().toUpperCase()], units = word.reduce((n, ch) => n + widthOf(ch), 0);
    a.style.setProperty('--fs', `${size.toFixed(1)}px`);
    a.style.setProperty('--w', Math.max(25, Math.min(300, (((W * 0.95) / size) * 1000 - 24 * word.length) / (3.6 * units))).toFixed(1));
  }
}
function menu(open, unseen = false) {
  if (!menuButton || open === nav.classList.contains('is-open')) return;
  if (open) fill();
  nav.classList.toggle('at-once', unseen);
  nav.classList.toggle('is-open', open);
  root.classList.toggle('menu-open', open);
  menuButton.setAttribute('aria-expanded', String(open));
  menuButton.textContent = open ? 'Close' : 'Menu';
  for (const el of $$('main, footer')) el.inert = open;
}
menuButton?.addEventListener('click', () => menu(!nav.classList.contains('is-open')));
addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && nav?.classList.contains('is-open')) { menu(false); menuButton.focus(); }
});
addEventListener('resize', () => { if (nav?.classList.contains('is-open')) fill(); });
matchMedia('(min-width: 861px)').addEventListener('change', (e) => { if (e.matches) menu(false); });

// ---------------------------------------------------------------- going places
const wipe = new Wipe();
// what a place is called on the way there, and the colour of the letters
const PLACES = {
  '#top': ['Skystone', '#0e0e10'], '#practice': ['Practice', '#0e0e10'], '#services': ['Services', '#1f4fff'], '#process': ['Process', '#ff5a1f'],
  '#clients': ['Clients', '#0e0e10'], '#contact': ['Contact', '#ff5a1f'], 'privacy/': ['Privacy', '#ff5a1f'], home: ['Skystone', '#ff5a1f'],
};

/** Puts the reading position, and the keyboard's, at a section. */
function visit(hash, push = true) {
  const id = hash.slice(1) || 'top', el = document.getElementById(id);
  if (!el) return;
  if (live()) window.__skystone.visit(id); else el.scrollIntoView();
  el.tabIndex = -1;
  el.focus({ preventScroll: true });
  if (push) try { history.pushState(null, '', id === 'top' ? location.pathname + location.search : hash); } catch { /* a sandboxed frame */ }
}

document.addEventListener('click', (e) => {
  const a = e.target.closest?.('a[href]');
  if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || a.target === '_blank' || a.hasAttribute('download')) return;
  const url = new URL(a.href), page = new URL(location.href), inside = a.getAttribute('href').startsWith('#');
  if (!inside && (url.origin !== page.origin || !/^https?:$/.test(url.protocol))) return;
  const x = e.clientX || innerWidth / 2;
  const same = inside || url.pathname === page.pathname;
  if (same && url.hash) {
    if (!live()) { menu(false); return; }
    e.preventDefault();
    const [name, color] = PLACES[url.hash] || ['Skystone', '#0e0e10'];
    wipe.through(name.toUpperCase(), color, x, () => { menu(false, true); if (a.hasAttribute('data-again')) window.__skystone.again(); visit(url.hash); });
  } else if (!same && !calm.matches) {
    e.preventDefault();
    const [name, color] = url.pathname.includes('/privacy') ? PLACES['privacy/'] : PLACES[url.hash] || PLACES.home;
    wipe.leave(name.toUpperCase(), color, x, url.href);
  }
});
addEventListener('popstate', () => { if (live()) visit(location.hash, false); });
addEventListener('pageshow', (e) => { if (e.persisted) wipe.clear(); });
wipe.arrive();

// ---------------------------------------------------------------- sound: off until it is asked for
const soundButton = $('[data-sound]');
if (soundButton && live() && (window.AudioContext || window.webkitAudioContext)) {
  soundButton.hidden = false;
  let sound = null;
  soundButton.addEventListener('click', async () => {
    const on = soundButton.getAttribute('aria-pressed') !== 'true';
    soundButton.setAttribute('aria-pressed', String(on));
    if (!sound) sound = new (await import('./type/sound.js')).Sound();
    if (on) { await sound.start(); window.__skystone.kit.sound = sound; sound.pluck(2, 0.7, 0.5); } else { window.__skystone.kit.sound = null; sound.stop(); }
  });
  document.addEventListener('visibilitychange', () => {
    if (!sound || soundButton.getAttribute('aria-pressed') !== 'true') return;
    if (document.hidden) sound.stop(); else sound.start();
  });
}

// ---------------------------------------------------------------- the sky over Dubai, in a sentence and, on the still edition, in the page's colours
function sky() {
  const el = $('[data-sky]');
  if (!el) return;
  const now = here(), c = palette(now.height);
  el.textContent = describe(now, clock());
  if (!live()) for (const [name, v] of Object.entries({ top: c.top, mid: c.mid, low: c.low, ink: c.ink, stone: c.stone })) root.style.setProperty(`--sky-${name}`, css(v));
}
sky();
setInterval(sky, 20000);

// ---------------------------------------------------------------- office hours in Dubai
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
function hours() {
  const office = $('[data-office]');
  if (!office) return;
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Dubai', hour: '2-digit', minute: '2-digit', weekday: 'short', hourCycle: 'h23' }).formatToParts(new Date());
  const get = (t) => parts.find((p) => p.type === t)?.value;
  const hm = `${get('hour')}:${get('minute')}`, day = DAYS.indexOf(get('weekday')), mins = +get('hour') * 60 + +get('minute');
  const workday = day >= 0 && day <= 4, open = workday && mins >= 9 * 60 && mins < 18 * 60;
  let next = 'tomorrow';
  if (workday && mins < 9 * 60) next = 'today';
  else if (day === 4 || day === 5) next = 'Sunday';
  const text = open ? `Open now · ${hm} in Dubai` : `Closed · ${hm} in Dubai · opens ${next} 09:00`;
  if (office.textContent !== text) office.textContent = text;
}
hours();
setInterval(hours, 20000);

// ---------------------------------------------------------------- the email. The page only prepares it: nothing is sent from here
const form = $('[data-compose]');
if (form) {
  const input = $('input', form), mail = $('[data-mail]', form), copy = $('[data-copy]', form), status = $('.copy-status', form);
  const to = mail.getAttribute('href'), address = copy.dataset.copy;
  let timer = 0;
  const say = (text, ms = 0) => {
    clearTimeout(timer);
    if (status.textContent !== text) status.textContent = text;
    if (ms) timer = setTimeout(() => { status.textContent = ''; }, ms);
  };
  input.addEventListener('input', () => {
    const line = input.value.trim();
    mail.href = line ? `${to}?body=${encodeURIComponent(`${line}\n\n`)}` : to;
    say(line ? 'Press Enter to open this in your email app. Nothing is sent from this page.' : '');
  });
  mail.addEventListener('click', () => say(`Opening your email app. If nothing happens, write to ${address}.`, 9000));
  form.addEventListener('submit', (e) => { e.preventDefault(); mail.click(); });
  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(address);
      say('Copied.', 2600);
    } catch {
      say(address, 9000);
    }
  });
}
