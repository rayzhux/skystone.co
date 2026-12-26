// Site behaviour that does not depend on the building: the menu, office hours, copying the address,
// and showing where the reader is.
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));

// ---------------------------------------------------------------- nav
const nav = $('[data-nav]');
const menuBtn = $('.nav-menu');
menuBtn?.addEventListener('click', () => {
  const open = !nav.classList.contains('is-open');
  nav.classList.toggle('is-open', open);
  menuBtn.setAttribute('aria-expanded', String(open));
  menuBtn.textContent = open ? 'Close' : 'Menu';
});
$$('.nav-links a').forEach((a) => a.addEventListener('click', () => {
  if (!nav.classList.contains('is-open')) return;
  nav.classList.remove('is-open');
  menuBtn.setAttribute('aria-expanded', 'false');
  menuBtn.textContent = 'Menu';
}));
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && nav.classList.contains('is-open')) menuBtn.click();
});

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
  office.classList.toggle('is-open', open);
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
const copyBtn = $('[data-copy]');
const copyStatus = $('.copy-status');
copyBtn?.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(copyBtn.dataset.copy);
    copyStatus.textContent = 'Copied.';
  } catch {
    copyStatus.textContent = copyBtn.dataset.copy;
  }
  setTimeout(() => { copyStatus.textContent = ''; }, 2600);
});

// ---------------------------------------------------------------- where the reader is
const top = $('[data-wall-top]');
const sections = $$('main section[id]');
const links = new Map($$('.nav-links a').map((a) => [a.getAttribute('href').slice(1), a]));
let queued = false;
function onScroll() {
  queued = false;
  if (!nav) return;
  nav.classList.toggle('is-stuck', scrollY > (top ? top.offsetTop * 0.35 : 8));
  nav.style.setProperty('--day', clamp(scrollY / Math.max(1, document.documentElement.scrollHeight - innerHeight)).toFixed(4));
  const mid = innerHeight * 0.45;
  const here = sections.find((s) => { const r = s.getBoundingClientRect(); return r.top <= mid && r.bottom > mid; });
  links.forEach((a, id) => { if (here?.id === id) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current'); });
}
addEventListener('scroll', () => { if (!queued) { queued = true; requestAnimationFrame(onScroll); } }, { passive: true });
addEventListener('resize', onScroll);
onScroll();
