// What the page does without the film: the menu on small screens, office hours in Dubai, copy address.
const $ = (s) => document.querySelector(s);

// ---------------------------------------------------------------- menu
const nav = $('[data-nav]'), menu = $('.nav-menu');
const setMenu = (open) => {
  nav.classList.toggle('is-open', open);
  menu.setAttribute('aria-expanded', String(open));
  menu.textContent = open ? 'Close' : 'Menu';
};
menu?.addEventListener('click', () => setMenu(!nav.classList.contains('is-open')));
document.querySelectorAll('.nav-links a').forEach((a) => a.addEventListener('click', () => setMenu(false)));
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && nav?.classList.contains('is-open')) { setMenu(false); menu.focus(); }
});

// ---------------------------------------------------------------- office hours (Dubai, GST)
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const office = $('[data-office]');
function tickOffice() {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Dubai', hour: '2-digit', minute: '2-digit', weekday: 'short', hourCycle: 'h23' }).formatToParts(new Date());
  const get = (t) => parts.find((p) => p.type === t)?.value;
  const now = `${get('hour')}:${get('minute')} in Dubai`, day = DAYS.indexOf(get('weekday')), mins = +get('hour') * 60 + +get('minute');
  const workday = day >= 0 && day <= 4;
  if (workday && mins >= 9 * 60 && mins < 18 * 60) office.textContent = `Open now · ${now}`;
  else {
    let next = 'tomorrow';
    if (workday && mins < 9 * 60) next = 'today';
    else if (day === 4 || day === 5) next = 'Sunday';
    office.textContent = `Closed · ${now} · opens ${next} 09:00`;
  }
}
if (office) { tickOffice(); setInterval(tickOffice, 20000); }

// ---------------------------------------------------------------- copy address
const copy = $('[data-copy]'), said = $('.copy-status');
copy?.addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(copy.dataset.copy); said.textContent = 'Copied.'; } catch { said.textContent = copy.dataset.copy; }
  setTimeout(() => { said.textContent = ''; }, 2600);
});
