// Functional checks for the site in a real browser: every scene, every way through it, and every fallback. Run it against
// the local files or the live site.
//
// Usage: node tools/check.mjs [base-url]     e.g. node tools/check.mjs https://skystone.co
// Terms that must never appear on the page can be added, one per line, to tools/banned.local.txt (not committed).
import fs from 'node:fs';
import { base, launch, open } from './lib.mjs';

const banned = ['construction', 'real estate', 'China', 'manufacturing'];
const local = new URL('./banned.local.txt', import.meta.url);
if (fs.existsSync(local)) banned.push(...fs.readFileSync(local, 'utf8').split('\n').map((s) => s.trim()).filter(Boolean));

const server = await base(process.argv[2]);
const BASE = server.url;
const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 };
let failed = 0;

/** Runs one group of checks with a log of its own, so that groups can run side by side. */
async function group(name, options, run) {
  const lines = [], errors = [];
  const ok = (pass, text) => { if (!pass) failed++; lines.push(`  ${pass ? 'PASS' : 'FAIL'} ${text}`); };
  const browser = await launch(options);
  const visit = async (path, o = {}) => {
    const { page, context } = await open(browser, BASE + path, o);
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error' && !/404/.test(m.text())) errors.push(m.text()); });
    return { page, context };
  };
  try {
    await run({ ok, visit, browser });
  } catch (e) {
    ok(false, `stopped: ${e.message.split('\n')[0]}`);
  }
  await browser.close();
  ok(errors.length === 0, errors.length ? `page errors: ${[...new Set(errors)].join(' | ')}` : 'no page errors');
  console.log(`${name}\n${lines.join('\n')}`);
}

const place = (page) => page.evaluate(() => ({
  hash: location.hash, y: scrollY, at: document.querySelector('.nav-links [aria-current]')?.hash || '', focus: document.activeElement?.id || '',
}));
const settled = (page) => page.waitForFunction(() => document.querySelector('.wipe')?.hidden, null, { timeout: 15000 });

// ---------------------------------------------------------------- every moment of the page, at six sizes of window
const SIZES = [[1440, 900], [1280, 620], [820, 1180], [720, 640], [390, 844], [360, 640]];
const timeline = ([width, height]) => group(`Timeline, ${width} × ${height}`, {}, async ({ ok, visit }) => {
  const { page } = await visit('/', { hold: true, viewport: { width, height }, ...(width < 900 ? { isMobile: true, hasTouch: true } : {}) });
  const r = await page.evaluate(() => {
    const S = window.__skystone, k = S.kit, W = innerWidth, H = innerHeight;
    k.stage.end = () => {}; // everything but the drawing itself
    const slides = [...document.querySelectorAll('.slide:not([data-hint], [data-again], .facts), .facts > div')], read = new Set(), cut = new Set();
    const name = (el) => (el.querySelector('h3') || el).textContent.trim().replace(/\s+/g, ' ').slice(0, 40);
    S.run(4);
    let n = 0, blank = 0, longest = 0; // moments, and how many in a row show nothing but a colour
    for (let y = 0; y <= k.end; y += k.VH * 0.05, n++) {
      window.scrollTo({ top: y, behavior: 'instant' });
      S.run(0.2, 30);
      blank = k.stage.n < 6 ? blank + 1 : 0;
      longest = Math.max(longest, blank);
      for (const el of slides) {
        if (!el.classList.contains('on') || +el.style.opacity < 0.97) continue;
        const b = el.getBoundingClientRect();
        if (b.top >= -1 && b.left >= -1 && b.right <= W + 1 && b.bottom <= H + 1) read.add(el); else cut.add(el);
      }
    }
    return {
      live: S.live, moments: n, longest, wide: document.documentElement.scrollWidth - W,
      unread: slides.filter((el) => !read.has(el)).map(name), cut: slides.filter((el) => cut.has(el) && !read.has(el)).map(name), slides: slides.length,
    };
  });
  ok(r.live, 'the live edition runs');
  ok(r.longest <= 6, `no stretch of the scroll is empty (at most ${(r.longest * 0.05).toFixed(2)} of a screen, over ${r.moments} moments)`);
  ok(!r.unread.length, `all ${r.slides} texts come up and fit in the window${r.unread.length ? `, except: ${r.unread.join(' / ')}` : ''}`);
  ok(r.wide <= 0, 'nothing is wider than the window');
});

// ---------------------------------------------------------------- the first page on a desktop
const desktop = () => group('Desktop', { args: ['--autoplay-policy=no-user-gesture-required'] }, async ({ ok, visit }) => {
  const { page, context } = await visit('/');
  const hosts = new Set();
  page.on('request', (r) => hosts.add(new URL(r.url()).hostname));
  await context.grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {});
  await page.waitForFunction(() => window.__skystone.kit.dot.on && document.querySelector('.hero-copy').classList.contains('on'), null, { timeout: 25000 });
  ok(true, 'the opening plays: the dot lands on the horizon');
  const sentence = await page.textContent('[data-sky]');
  ok(/Dubai: \d\d:\d\d/.test(sentence), `the sky says what it is: "${sentence}"`);

  await page.click('.nav-links a[href="#services"]');
  await page.waitForFunction(() => location.hash === '#services', null, { timeout: 15000 });
  await settled(page);
  let p = await place(page);
  ok(p.at === '#services' && p.focus === 'services' && p.y > 1000, `a link in the navigation goes to its section (${JSON.stringify(p)})`);
  await page.goBack();
  await page.waitForFunction(() => !location.hash && scrollY < 5, null, { timeout: 5000 });
  ok(true, 'the back button returns to the top');

  await page.evaluate(() => window.__skystone.visit('contact'));
  await page.waitForFunction(() => document.querySelector('.contact-panel').classList.contains('on'), null, { timeout: 8000 });
  const office = (await page.textContent('[data-office]')).trim();
  ok(/^(Open now|Closed) · \d\d:\d\d in Dubai/.test(office), `office hours: "${office}"`);
  await page.fill('#first-line', 'We need a second opinion');
  await page.waitForTimeout(300);
  const mail = await page.getAttribute('[data-mail]', 'href'), said = await page.textContent('.copy-status');
  ok(mail === 'mailto:contact@skystone.co?body=We%20need%20a%20second%20opinion%0A%0A' && /Nothing is sent/.test(said), `a first line goes into the email (${mail})`);
  await page.click('[data-copy]');
  await page.waitForTimeout(200);
  ok(/^(Copied\.|contact@skystone\.co)$/.test(await page.textContent('.copy-status')), 'the address can be copied');

  await page.click('[data-sound]');
  await page.waitForFunction(() => window.__skystone.kit.sound?.on, null, { timeout: 8000 });
  ok(await page.getAttribute('[data-sound]', 'aria-pressed') === 'true', 'sound comes on when asked for');
  await page.click('[data-sound]');
  ok(await page.evaluate(() => !window.__skystone.kit.sound) && await page.getAttribute('[data-sound]', 'aria-pressed') === 'false', 'and goes off again');

  await page.evaluate(() => { window.__skystone.visit('top'); document.querySelector('.footer-meta a').focus(); });
  await page.waitForFunction(() => document.querySelector('.footer-panel').classList.contains('on'), null, { timeout: 8000 });
  ok(true, 'the keyboard reaches text in a scene that is not on, and the scene follows');
  await page.click('[data-again]');
  await page.waitForFunction(() => scrollY < 5, null, { timeout: 15000 });
  await settled(page);
  ok(true, 'the last full stop leads back to the first question');

  await page.evaluate(() => window.__skystone.go('process', 0.5));
  await page.waitForTimeout(300);
  const before = await page.evaluate(() => scrollY);
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => window.__skystone?.ready);
  const after = await page.evaluate(() => scrollY);
  ok(before > 0 && Math.abs(before - after) < 40, `a reload keeps the place (${before} → ${after})`);

  await page.goto(`${BASE}/?again#clients`, { waitUntil: 'load' });
  await page.waitForFunction(() => document.querySelector('.nav-links [aria-current]')?.hash === '#clients', null, { timeout: 8000 });
  ok(true, 'an address with a section in it opens there');

  const here = new URL(BASE).hostname, others = [...hosts].filter((h) => h !== here && !/^fonts\.(googleapis|gstatic)\.com$/.test(h));
  ok(!others.length, `nothing is asked of other hosts than Google Fonts${others.length ? `: ${others.join(', ')}` : ''}`);
});

// ---------------------------------------------------------------- the first page on a phone
const phone = () => group('Phone', {}, async ({ ok, visit }) => {
  const { page } = await visit('/', PHONE);
  await page.tap('.nav-menu');
  await page.waitForTimeout(700);
  const menu = await page.evaluate(() => ({
    open: document.querySelector('.nav-menu').getAttribute('aria-expanded'), inert: document.querySelector('main').inert,
    words: [...document.querySelectorAll('.nav-links a')].map((a) => { const r = document.createRange(); r.selectNodeContents(a); const b = r.getBoundingClientRect(); return b.width / innerWidth; }),
  }));
  ok(menu.open === 'true' && menu.inert, 'the menu opens and takes the page behind it out of reach');
  ok(menu.words.length === 5 && menu.words.every((w) => w > 0.85 && w <= 1), `its words are as wide as the window (${menu.words.map((w) => `${Math.round(w * 100)}%`).join(', ')})`);
  await page.keyboard.press('Escape');
  ok(await page.getAttribute('.nav-menu', 'aria-expanded') === 'false', 'Escape closes it');
  await page.waitForTimeout(700);
  await page.tap('.nav-menu');
  await page.waitForTimeout(700);
  await page.tap('.nav-links a[href="#process"]');
  await page.waitForFunction(() => location.hash === '#process', null, { timeout: 15000 });
  await settled(page);
  const p = await place(page);
  ok(p.at === '#process' && await page.evaluate(() => !document.querySelector('main').inert && document.querySelector('.nav-menu').getAttribute('aria-expanded') === 'false'), 'a word in it goes there and closes it');
});

// ---------------------------------------------------------------- the still edition
const inPage = () => {
  const W = document.documentElement.clientWidth;
  const rows = [...document.querySelectorAll('.giant .r')].map((r) => { const g = document.createRange(); g.selectNodeContents(r); const b = g.getBoundingClientRect(); return { text: r.textContent, share: b.width / W }; }).filter((r) => r.share);
  const hidden = [...document.querySelectorAll('main h1, main h2, main h3, main p, main dt, main dd, main a, main input')].filter((el) => !el.closest('[aria-hidden]') && !el.matches('.copy-status') && (!el.offsetWidth || +getComputedStyle(el).opacity < 0.9)).map((el) => el.textContent.slice(0, 30));
  return { rows: rows.length, off: rows.filter((r) => r.share < 0.9 || r.share > 1).map((r) => `${r.text} ${Math.round(r.share * 100)}%`), hidden, wide: document.documentElement.scrollWidth - W };
};
const still = () => group('Still edition', {}, async ({ ok, visit }) => {
  for (const [name, o] of [['desktop', { viewport: { width: 1280, height: 800 } }], ['phone', PHONE]]) {
    const { page, context } = await visit('/', { ...o, reducedMotion: 'reduce' });
    const r = await page.evaluate(inPage);
    ok(await page.evaluate(() => window.__skystone.live === false), `less motion on a ${name}: nothing runs`);
    ok(!r.hidden.length && r.wide <= 0, `${name}: all of the text is there${r.hidden.length ? `, except: ${r.hidden.join(' / ')}` : ''}`);
    ok(r.rows > 15 && !r.off.length, `${name}: each of ${r.rows} rows is as wide as the page${r.off.length ? `, except: ${r.off.join(' / ')}` : ''}`);
    const fonts = await page.evaluate(() => [...new Set([...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family.replace(/"/g, '')))]);
    ok(['Skystone Elastic', 'Geist', 'Newsreader'].every((f) => fonts.includes(f)), `${name}: fonts loaded (${fonts.join(', ')})`);
    await context.close();
  }
  const { page } = await visit('/', { javaScriptEnabled: false });
  ok(await page.isVisible('h1') && await page.isVisible('#contact-title') && await page.isVisible('.nav-links a[href="#contact"]'), 'no JavaScript: the page and its navigation are there');
});
const noWebgl = () => group('No WebGL', { args: ['--disable-webgl', '--disable-webgl2', '--disable-3d-apis'] }, async ({ ok, visit }) => {
  const { page } = await visit('/');
  const r = await page.evaluate(inPage);
  ok(await page.evaluate(() => window.__skystone.live === false && !document.documentElement.classList.contains('live')), 'the still edition takes over');
  ok(!r.hidden.length && !r.off.length, 'with all of its text');
});

// ---------------------------------------------------------------- the pages behind it, and the words on all of them
const inner = () => group('Other pages', {}, async ({ ok, visit, browser }) => {
  const { page, context } = await visit('/privacy/');
  ok(/Privacy\s*policy/i.test(await page.textContent('h1')) && await page.isVisible('.prose h2'), 'the privacy page');
  await page.click('.wordmark');
  await page.waitForFunction(() => window.__skystone?.live, null, { timeout: 20000 });
  await settled(page);
  ok(await page.evaluate(() => !document.documentElement.classList.contains('arriving') && location.pathname === '/'), 'from one page to the next through a word, and the word opens again');

  const res = await page.goto(`${BASE}/no-such/page`, { waitUntil: 'load' });
  ok(res.status() === 404 && await page.isVisible('h1') && await page.evaluate(() => document.fonts.ready.then(() => [...document.fonts].some((f) => /Newsreader|Geist/.test(f.family) && f.status === 'loaded'))), `an address that does not exist (${res.status()})`);
  await context.close();

  const plain = await browser.newContext({ javaScriptEnabled: false }), words = await plain.newPage(), hits = [];
  for (const at of ['/', '/privacy/', '/no-such-page']) {
    await words.goto(BASE + at, { waitUntil: 'domcontentloaded' });
    const text = await words.content();
    for (const w of banned) if (new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\b|$)`, 'i').test(text)) hits.push(`${w} on ${at}`);
  }
  ok(!hits.length, `no retired or excluded terms (${banned.length} checked)${hits.length ? `: ${hits.join(', ')}` : ''}`);
});

// a few at a time: each has a browser of its own
const queue = [desktop, phone, still, inner, noWebgl, ...SIZES.map((s) => () => timeline(s))];
await Promise.all([0, 1, 2].map(async () => { while (queue.length) await queue.shift()(); }));
await server.close();
console.log(failed ? `\n${failed} failed` : '\nall passed');
if (failed) process.exit(1);
