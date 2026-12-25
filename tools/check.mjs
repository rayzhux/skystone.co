// Functional checks for the site, in a real browser. Run against the local build or the live site.
//
// Usage: node tools/check.mjs [base-url] [group ...]     e.g. node tools/check.mjs https://skystone.co pages
// Groups: words, film, stone, phone, stills, pages. All of them by default; they share nothing, so they can run side
// by side. Terms that must never appear can be added, one per line, to tools/banned.local.txt (not committed).
import fs from 'node:fs';
import path from 'node:path';
import { PUBLIC, STONE, base, launch } from './lib.mjs';

const args = process.argv.slice(2), given = args.find((a) => /^https?:/.test(a)), only = args.filter((a) => a !== given);
const server = await base(given), BASE = server.url;
const browser = await launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
let failed = 0;
const ok = (c, m) => { if (!c) failed++; console.log((c ? 'PASS ' : 'FAIL ') + m); };

// Without a GPU every frame takes a while, so the film is checked in a small window and waits are generous.
const SMALL = { viewport: { width: 520, height: 480 } };
async function open(url, { quiet = false, js = '', ...options } = {}) {
  const context = await browser.newContext({ ...SMALL, acceptDownloads: true, ...options });
  await context.grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {});
  if (js) await context.addInitScript(js);
  const page = await context.newPage();
  page.on('pageerror', (e) => ok(false, `page error on ${url}: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && !quiet) ok(false, `console error on ${url}: ${m.text()}`); });
  page.response = await page.goto(BASE + url, { waitUntil: 'load' });
  if (options.javaScriptEnabled !== false) await page.waitForFunction(() => document.documentElement.dataset.ready, null, { timeout: 60000 });
  return page;
}
const mode = (page) => page.evaluate(() => document.documentElement.dataset.ready);
const has = (page, cls) => page.evaluate((c) => document.documentElement.classList.contains(c), cls);
const top = (page) => page.evaluate(() => Math.round(scrollY));
const until = (page, fn, arg) => page.waitForFunction(fn, arg, { timeout: 25000 }).then(() => true, () => false);

const groups = {
  /** what the pages say, whatever the browser can draw */
  async words() {
    const banned = ['construction', 'real estate', 'China', 'manufacturing'], local = new URL('./banned.local.txt', import.meta.url);
    if (fs.existsSync(local)) banned.push(...fs.readFileSync(local, 'utf8').split('\n').map((s) => s.trim()).filter(Boolean));
    for (const url of ['/', '/privacy/', '/no-such-page']) {
      const page = await open(url, { javaScriptEnabled: false, quiet: true, viewport: { width: 1280, height: 800 } });
      const text = await page.evaluate(() => document.body.innerText + ' ' + document.head.innerHTML);
      const hits = banned.filter((w) => new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\b|$)`, 'i').test(text));
      ok(!hits.length, `${url} has no retired or excluded terms (${banned.length} checked${hits.length ? ': ' + hits.join(', ') : ''})`);
      if (url === '/') {
        ok(/Skystone Partners L\.L\.C-FZ/.test(text) && /does not constitute financial, legal, or investment advice/.test(text), 'legal name and disclaimer are in the footer');
        const hidden = await page.evaluate(() => [...document.querySelectorAll('h1, h2, h3, main p, dd')].filter((e) => !e.closest('[hidden]') && !e.getClientRects().length).map((e) => e.textContent.trim().slice(0, 40)));
        ok(!hidden.length, `without JavaScript every heading and paragraph is on the page${hidden.length ? ', but not: ' + hidden.join(' / ') : ''}`);
      }
      await page.context().close();
    }
  },

  /** the live film: scrolling, jumping, playing, holding */
  async film() {
    const page = await open('/?gpu=any');
    ok(await mode(page) === 'live', `the film runs live (${await mode(page)})`);
    ok(await page.isVisible('[data-bar]') && await page.isVisible('[data-hold]'), 'the bar and the hold button are there');
    const fonts = await page.evaluate(() => [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family.replace(/"/g, '')));
    ok(fonts.includes('Geist'), 'Geist is loaded');

    await page.click('.nav-menu');
    await page.click('.nav-links a[href="#contact"]');
    ok(await until(page, () => document.documentElement.classList.contains('is-day') && location.hash === '#contact'), 'the menu cuts to Contact, by day');
    ok(await page.evaluate(() => document.activeElement.id) === 'contact', 'focus goes along');
    ok(/Open now|Closed/.test(await page.textContent('[data-office]')), `office status: "${(await page.textContent('[data-office]')).trim()}"`);
    await page.evaluate(() => document.querySelector('[data-copy]').click());
    await page.waitForTimeout(300);
    ok(/Copied|contact@skystone\.co/.test(await page.textContent('.copy-status')), 'the address can be copied');

    await page.focus('[data-track]');
    await page.keyboard.press('Home');
    ok(await until(page, () => scrollY < 5 && !document.documentElement.classList.contains('is-day')), 'Home on the bar goes back to the night');
    await page.keyboard.press('ArrowRight');
    ok(await until(page, () => scrollY > 100), 'an arrow key goes to the next scene');
    await page.waitForTimeout(1500);

    const y0 = await top(page);
    await page.click('[data-play]');
    ok(await until(page, (y) => scrollY > y + 20, y0) && await page.getAttribute('[data-play]', 'aria-label') === 'Pause the film', 'play moves the film on');
    await page.mouse.move(260, 200);
    await page.mouse.wheel(0, 40);
    ok(await until(page, () => document.querySelector('[data-play]').getAttribute('aria-label') === 'Play the film'), 'any scroll by hand stops it');

    await page.mouse.move(260, 120);
    await page.mouse.down();
    ok(await until(page, () => document.documentElement.classList.contains('is-holding')), 'pressing and holding opens the stone');
    await page.mouse.up();
    ok(await until(page, () => !document.documentElement.classList.contains('is-holding')), 'letting go closes it');

    await page.click('[data-sound]');
    await page.waitForTimeout(1200);
    ok(await page.getAttribute('[data-sound]', 'aria-pressed') === 'true', 'sound turns on');
    await page.click('[data-sound]');
    ok(await page.getAttribute('[data-sound]', 'aria-pressed') === 'false', 'and off');

    await page.evaluate(() => document.querySelector('.world-canvas').getContext('webgl2').getExtension('WEBGL_lose_context').loseContext());
    ok(await until(page, () => document.documentElement.classList.contains('is-stills')), 'when the graphics driver gives up, the stills take over');
  },

  /** the stone of a visit: its number, its picture and its link */
  async stone() {
    const page = await open(`/?gpu=any#stone-${STONE}`);
    ok(/This stone was cut on/.test(await page.textContent('[data-stone-line]')) && await page.evaluate(() => !document.querySelector('[data-stone-new]').hidden), 'a shared link shows the stone it names');
    await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
    ok(await until(page, () => document.documentElement.classList.contains('is-day')), 'the last scene is in daylight');
    const [file] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.evaluate(() => document.querySelector('[data-stone-save]').click())]);
    ok(file.suggestedFilename() === `skystone-${STONE}.jpg`, `its picture is saved as ${file.suggestedFilename()}`);
    await page.evaluate(() => document.querySelector('[data-stone-new]').click());
    ok(/when you arrived/.test(await page.textContent('[data-stone-line]')), 'a new one can be cut');
  },

  /** a phone: the menu, a deep link, nothing wider than the screen */
  async phone() {
    const page = await open('/?gpu=any#process', { viewport: { width: 390, height: 700 }, isMobile: true, hasTouch: true });
    ok(await page.evaluate(() => Math.abs(document.querySelector('#process .pin').getBoundingClientRect().top) < 2), 'a deep link opens on its scene');
    ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'the page is no wider than the screen');
    await page.tap('.nav-menu');
    ok(await page.getAttribute('.nav-menu', 'aria-expanded') === 'true' && await page.isVisible('.nav-links a[href="#clients"]'), 'the menu opens');
    await page.tap('.nav-links a[href="#clients"]');
    ok(await page.getAttribute('.nav-menu', 'aria-expanded') === 'false' && await until(page, () => location.hash === '#clients'), 'and closes once a section is picked');
  },

  /** every reason not to run the film, and a picture for every scene */
  async stills() {
    for (const [why, options] of [['reduced motion', { reducedMotion: 'reduce' }], ['no WebGL2', { js: 'HTMLCanvasElement.prototype.getContext = ((g) => function (k, ...a) { return k === "webgl2" ? null : g.call(this, k, ...a); })(HTMLCanvasElement.prototype.getContext);' }]]) {
      const page = await open('/', options);
      ok(await mode(page) === 'stills' && !(await has(page, 'is-world')), `${why}: still pictures`);
      ok(await until(page, () => { const i = document.querySelector('.world-stills .is-on'); return i && i.naturalWidth > 0; }), `${why}: the first one is showing`);
      ok(!(await page.isVisible('[data-bar]')) && !(await page.isVisible('[data-hold]')), `${why}: controls of the live film are hidden`);
      await page.evaluate(() => document.querySelector('#clients').scrollIntoView());
      ok(await until(page, () => /\/clients\.webp$/.test(document.querySelector('.world-stills .is-on')?.src || '')), `${why}: each scene brings its own`);
      await page.context().close();
    }
    const names = ['index.html', '404.html', 'privacy/index.html'].flatMap((f) => [...fs.readFileSync(path.join(PUBLIC, f), 'utf8').matchAll(/data-still="([^"]+)"/g)].map((m) => m[1]));
    const files = ['wide', 'mid', 'tall'].flatMap((s) => [...new Set(names)].map((n) => `${s}/${n}.webp`)).concat(['pano', 'full'].flatMap((s) => [`${s}/hero.webp`, `${s}/day.webp`]));
    const missing = files.filter((f) => !fs.existsSync(path.join(PUBLIC, 'stills', f)));
    ok(!missing.length, `every scene has all its stills${missing.length ? ': missing ' + missing.join(', ') : ''}`);
  },

  /** the other pages, and what the head of the home page points to */
  async pages() {
    const privacy = await open('/privacy/?gpu=any');
    ok(privacy.response.status() === 200 && /Privacy/.test(await privacy.textContent('h1')), 'the privacy page opens');
    ok(await mode(privacy) === 'live' && await has(privacy, 'is-day'), 'in the same world, by day');
    ok(await privacy.isVisible('.nav-cta'), 'with a way back');
    await privacy.context().close();
    const lost = await open('/no-such-page?gpu=any', { quiet: true });
    ok(lost.response.status() === 404 && /isn’t here/.test(await lost.textContent('h1')), 'unknown addresses are a 404 with a page of their own');
    ok(await mode(lost) === 'live', 'which runs the film too');
    const home = await lost.request.get(BASE + '/'), html = await home.text();
    const refs = [...html.matchAll(/(?:href|src)="(\/[^"#]*)"/g)].map((m) => m[1]).concat('/stills/og.jpg', '/world/score.js');
    const dead = [];
    for (const r of new Set(refs)) if ((await lost.request.get(BASE + r)).status() !== 200) dead.push(r);
    ok(!dead.length, `every file the home page asks for is there (${new Set(refs).size} checked${dead.length ? ': missing ' + dead.join(', ') : ''})`);
    await lost.context().close();
  },
};
const unknown = only.filter((g) => !groups[g]);
if (unknown.length) { console.error(`no such group: ${unknown.join(', ')}\ngroups: ${Object.keys(groups).join(', ')}`); process.exit(1); }
for (const [name, run] of Object.entries(groups)) {
  if (only.length && !only.includes(name)) continue;
  try { await run(); } catch (e) { ok(false, `${name}: ${e.message.split('\n')[0]}`); }
}
await browser.close();
await server.close();
console.log(failed ? `${failed} failed` : 'all passed');
if (failed) process.exit(1);
