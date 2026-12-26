// What the page does apart from the map: the menu, the key to the five disciplines, the four stages, the place
// names, office hours and the copy button. Everything is readable without it.
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));

// ---------------------------------------------------------------- the menu on small screens
const nav = $('[data-nav]'), menu = $('.nav-menu');
function setMenu(open) {
  nav.classList.toggle('is-open', open);
  menu.setAttribute('aria-expanded', String(open));
  menu.textContent = open ? 'Close' : 'Menu';
  document.body.style.overflow = open ? 'hidden' : '';
}
menu?.addEventListener('click', () => setMenu(!nav.classList.contains('is-open')));
$$('.nav-links a').forEach((a) => a.addEventListener('click', () => { if (nav.classList.contains('is-open')) setMenu(false); }));
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && nav?.classList.contains('is-open')) { setMenu(false); menu.focus(); } });

// ---------------------------------------------------------------- where the reader is
const panel = $('.svc-panel'), items = $$('.svc'), steps = $$('.svc-step');
// a second copy of the key, in the other tone, for the moment when night crosses it (map/page.js shows its half)
const twin = panel?.cloneNode(true), ONLY_ONCE = ['id', 'data-quiet', 'data-edge', 'data-quiet-flow', 'data-plate-flow', 'data-step'];
if (twin) {
  for (const el of [twin, ...$$('*', twin)]) for (const name of ONLY_ONCE) el.removeAttribute(name);
  twin.className = 'svc-panel svc-twin on-night';
  twin.setAttribute('aria-hidden', 'true');
  twin.inert = true;
  panel.after(twin);
}
const doubles = twin ? $$('.svc', twin) : [];
const process = $('#process'), stages = $$('.stage');
const sections = $$('main > section[id]'), links = $$('.nav-links a');
const place = $('[data-place]'), plates = $$('[data-plate], [data-plate-flow]');
const flowing = matchMedia('(max-width: 899px)');

// each landscape is a real one; these name it
const time = () => new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Dubai', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date());
const PLACES = {
  coast: () => 'The Musandam coast, one line for every 30 metres',
  massif: () => 'Jebel Jais, 1,934 metres, one line for every 25',
  dunes: () => 'The dunes of Liwa',
  wadis: () => 'Wadi Bih and the streams that feed it',
  sheets: () => 'The same mountains in sheets 125 metres thick',
  // the map turns the sky to this minute; its still picture does not
  night: () => (document.documentElement.classList.contains('has-stills') ? 'The stars over Dubai, looking north' : `The stars over Dubai at ${time()}, looking north`),
  ridges: () => 'Sunrise over the Hajar Mountains',
};
let shown = '';
function name(id) {
  const text = PLACES[id]?.() || '';
  if (text === shown) return;
  shown = text;
  place.classList.remove('is-in');
  setTimeout(() => { if (shown !== text) return; place.textContent = text; if (text) place.classList.add('is-in'); }, place.textContent ? 260 : 0);
}

function look() {
  const vh = innerHeight, middle = vh / 2;
  // the discipline on show
  if (steps.length && !flowing.matches) {
    let k = steps.findIndex((s) => s.getBoundingClientRect().bottom > middle);
    if (k < 0) k = steps.length - 1;
    items.forEach((li, i) => { li.classList.toggle('is-now', i === k); doubles[i]?.classList.toggle('is-now', i === k); $('button', li).setAttribute('aria-current', String(i === k)); });
  }
  // the stages: each new horizon lights one
  if (process) {
    const r = process.getBoundingClientRect(), on = flowing.matches ? stages.map((s) => s.getBoundingClientRect().top < vh * 0.8) : null;
    const p = clamp((middle - r.top - vh * 0.4) / Math.max(1, r.height - vh * 1.5));
    stages.forEach((s, i) => s.classList.toggle('is-on', on ? on[i] : 0.6 + 3.4 * p > i + 0.45));
  }
  let now = null;
  for (const s of sections) if (s.getBoundingClientRect().top <= middle) now = s.id;
  links.forEach((a) => { if (a.hash === `#${now}`) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current'); });
  if (place) {
    let id = '';
    for (const el of plates) { const r = el.getClientRects()[0]; if (!r || (el.dataset.plateFlow && !flowing.matches)) continue; if (r.top <= middle && r.bottom > middle) id = el.dataset.plate || el.dataset.plateFlow; }
    name(id);
  }
}
let queued = false;
const again = () => { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; look(); }); } };
addEventListener('scroll', again, { passive: true });
addEventListener('resize', again);
flowing.addEventListener('change', again);
look();

// a title in the key brings its landscape up
items.forEach((li, i) => $('button', li).addEventListener('click', () => {
  // in one column a discipline has its own screen, with its words at the foot
  const r = (flowing.matches ? li : steps[i]).getBoundingClientRect();
  scrollTo({ top: scrollY + (flowing.matches ? r.bottom - innerHeight : r.top + r.height / 2 - innerHeight / 2) });
}));

// ---------------------------------------------------------------- office hours (Dubai, GST)
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
function tickOffice() {
  const office = $('[data-office]');
  if (!office) return;
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Dubai', hour: '2-digit', minute: '2-digit', weekday: 'short', hourCycle: 'h23' }).formatToParts(new Date());
  const get = (t) => parts.find((p) => p.type === t)?.value;
  const hm = `${get('hour')}:${get('minute')}`;
  const day = DAYS.indexOf(get('weekday'));
  const mins = +get('hour') * 60 + +get('minute');
  const workday = day >= 0 && day <= 4;
  const open = workday && mins >= 9 * 60 && mins < 18 * 60;
  if (open) {
    office.textContent = `Open now · ${hm} in Dubai`;
  } else {
    let next = 'tomorrow';
    if (workday && mins < 9 * 60) next = 'today';
    else if (day === 4 || day === 5) next = 'Sunday';
    office.textContent = `Closed · ${hm} in Dubai · opens ${next} 09:00`;
  }
}
tickOffice();
setInterval(tickOffice, 20000);

// ---------------------------------------------------------------- copy address
const copy = $('[data-copy]'), status = $('.copy-status');
copy?.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(copy.dataset.copy);
    status.textContent = 'Copied.';
  } catch {
    status.textContent = copy.dataset.copy;
  }
  setTimeout(() => { status.textContent = ''; }, 2600);
});
