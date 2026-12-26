// The page's own behaviour: menu, bar, copying the address, office hours. The stone is in /stone/.
const root = document.documentElement;
const $ = (s, p = document) => p.querySelector(s);
const $$ = (s, p = document) => [...p.querySelectorAll(s)];

// ---- the menu, on small screens
const menu = $('[data-menu]'), links = $('#links');
function open(on) {
  root.classList.toggle('menu-open', on);
  menu.setAttribute('aria-expanded', String(on));
  menu.textContent = on ? 'Close' : 'Menu';
  $$('main, .footer').forEach((el) => { el.inert = on; });      // while it is open, the page behind it is out of reach
}
if (menu && links) {
  menu.addEventListener('click', () => open(menu.getAttribute('aria-expanded') !== 'true'));
  links.addEventListener('click', (e) => { if (e.target.closest('a')) open(false); });
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && root.classList.contains('menu-open')) { open(false); menu.focus(); } });
  matchMedia('(min-width: 961px)').addEventListener('change', (e) => { if (e.matches) open(false); });
}

// ---- the bar gets its edge once the page has moved, and marks where you are
const bar = $('[data-bar]');
const parts = $$('.links a[href^="#"]').map((a) => ({ a, el: $(a.getAttribute('href')) }));
function place() {
  bar?.classList.toggle('is-off', scrollY > 12);
  let here = null;
  for (const p of parts) if (p.el && p.el.getBoundingClientRect().top < innerHeight * 0.4) here = p;
  for (const p of parts) if (p === here) p.a.setAttribute('aria-current', 'true'); else p.a.removeAttribute('aria-current');
}
let due = 0;
addEventListener('scroll', () => { due ||= requestAnimationFrame(() => { due = 0; place(); }); }, { passive: true });
addEventListener('resize', place);
place();

// ---- copying the address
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
    const works = (n) => n % 7 <= 4, now = works(day) && h >= 9 && h < 18;
    let text = 'Open now';
    if (!now) {
      let n = works(day) && h < 9 ? 0 : 1;
      while (!works(day + n)) n++;
      text = `Closed now. Opens ${n === 0 ? 'today' : n === 1 ? 'tomorrow' : NAMES[(day + n) % 7]} at 09:00`;
    }
    office.textContent = text;
  };
  tell();
  setInterval(tell, 60000);
}
