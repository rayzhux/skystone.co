// The page's own behaviour: menu, bar, arrivals, copying the address, office hours. The artwork is in /art/.
const root = document.documentElement;
const $ = (s, p = document) => p.querySelector(s);
const $$ = (s, p = document) => [...p.querySelectorAll(s)];

// ---- menu, for small screens
const menu = $('[data-menu]'), links = $('#links');
function open(on) {
  root.classList.toggle('menu-open', on);
  menu.setAttribute('aria-expanded', String(on));
  menu.textContent = on ? 'Close' : 'Menu';
}
menu?.addEventListener('click', () => open(menu.getAttribute('aria-expanded') !== 'true'));
links?.addEventListener('click', (e) => { if (e.target.closest('a')) open(false); });
addEventListener('keydown', (e) => { if (e.key === 'Escape' && root.classList.contains('menu-open')) { open(false); menu.focus(); } });
matchMedia('(min-width: 961px)').addEventListener('change', (e) => { if (e.matches) open(false); });

// ---- the bar turns to paper once the first sheet has gone, and marks where you are
const bar = $('[data-bar]'), hero = $('.hero');
const parts = $$('.links a').map((a) => ({ a, el: $(a.getAttribute('href')) }));
function place() {
  bar.classList.toggle('is-off', scrollY > (hero ? hero.offsetHeight - 80 : 0));
  let here = null;
  for (const p of parts) if (p.el && p.el.getBoundingClientRect().top < innerHeight * 0.4) here = p;
  for (const p of parts) if (p === here) p.a.setAttribute('aria-current', 'true'); else p.a.removeAttribute('aria-current');
}
let due = 0;
addEventListener('scroll', () => { due ||= requestAnimationFrame(() => { due = 0; place(); }); }, { passive: true });
addEventListener('resize', place);
place();

// ---- things arrive as they are reached
const seen = new IntersectionObserver((list) => {
  for (const e of list) if (e.isIntersecting) { e.target.classList.add('in'); seen.unobserve(e.target); }
}, { rootMargin: '0px 0px -8% 0px' });
$$('.rise').forEach((el) => seen.observe(el));

// ---- the four stages follow the scroll
const process = $('.process'), stages = $$('[data-stages] .stage');
if (process) {
  const turn = () => {
    const r = process.getBoundingClientRect(), t = -r.top / Math.max(1, r.height - innerHeight);
    const n = Math.max(0, Math.min(stages.length - 1, Math.floor(t * stages.length * 0.999)));
    stages.forEach((s, i) => { s.classList.toggle('is-on', i === n); s.classList.toggle('is-past', i < n); });
  };
  addEventListener('scroll', turn, { passive: true });
  turn();
}

// ---- copy the address
$$('[data-copy]').forEach((b) => b.addEventListener('click', async () => {
  const note = $('[data-copy-note]');
  try { await navigator.clipboard.writeText(b.dataset.copy); note.textContent = 'Address copied.'; } catch { note.textContent = b.dataset.copy; }
  setTimeout(() => { note.textContent = ''; }, 4000);
}));

// ---- is the office open? Sunday to Thursday, 09:00 to 18:00, Dubai time
const office = $('[data-office]');
if (office) {
  const NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const tell = () => {
    const d = new Date(Date.now() + 4 * 3600000), day = d.getUTCDay(), h = d.getUTCHours() + d.getUTCMinutes() / 60;
    const works = (n) => n % 7 <= 4, open = works(day) && h >= 9 && h < 18;
    let text = 'Open now';
    if (!open) {
      let n = works(day) && h < 9 ? 0 : 1;
      while (!works(day + n)) n++;
      text = `Closed now. Opens ${n === 0 ? 'today' : n === 1 ? 'tomorrow' : NAMES[(day + n) % 7]} at 09:00`;
    }
    office.textContent = text;
    office.classList.toggle('is-open', open);
  };
  tell();
  setInterval(tell, 60000);
}
