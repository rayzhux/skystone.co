// Functional checks for the site and its map, in a real browser. Run against the local build or the live site.
//
//   node tools/check.mjs [base-url] [part …]      e.g. node tools/check.mjs https://skystone.co
//   parts: pace map words lowwords phonewords page links phone still pages       (all of them unless some are named)
//
// On a machine without a graphics card set SOFTWARE_GL=1. Terms that must never appear on the page can be added, one
// per line, to tools/banned.local.txt (not committed).
import fs from 'node:fs';
import { base, launch } from './lib.mjs';

const given = process.argv.slice(2), address = given.find((a) => a.startsWith('http')), named = given.filter((a) => !a.startsWith('http'));
const server = await base(address), BASE = server.url, browser = await launch(), errors = [];
let failed = 0;
const ok = (c, m) => { if (!c) failed++; console.log((c ? 'PASS ' : 'FAIL ') + m); };

const banned = ['construction', 'real estate', 'China', 'manufacturing'];
const local = new URL('./banned.local.txt', import.meta.url);
if (fs.existsSync(local)) banned.push(...fs.readFileSync(local, 'utf8').split('\n').map((s) => s.trim()).filter(Boolean));

const SETTLE = 'html{scroll-behavior:auto!important} *,*::before,*::after{transition:none!important}';
async function open(where, options = {}, from = browser) {
  const context = await from.newContext({ viewport: { width: 1440, height: 900 }, ...options }), page = await context.newPage();
  page.on('pageerror', (e) => errors.push(`${where}: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/404 \(Not Found\)/.test(m.text())) errors.push(`${where}: ${m.text()}`); if (/^map:/.test(m.text())) errors.push(`${where}: ${m.text()}`); });
  await page.goto(BASE + where, { waitUntil: 'load' });
  if (options.javaScriptEnabled !== false) await page.evaluate(() => document.fonts.ready.then(() => {}));
  return page;
}
/** Scrolls the held page to a height, waits for the land it needs, and draws one frame there. */
async function stand(page, y, seconds = 3) {
  await page.evaluate((v) => scrollTo(0, v), y);
  await page.waitForTimeout(360);       // the place name takes a moment to change
  await page.waitForFunction(() => window.__map.ready(), null, { timeout: 60000 });
  await page.evaluate((s) => window.__map.paint(s), seconds);
}
/** Runs a job for every item, a few at a time, each worker with a page of its own. */
async function share(items, lanes, start, job) {
  const left = [...items];
  await Promise.all(Array.from({ length: Math.min(lanes, left.length) }, async () => { const page = await start(); while (left.length) await job(page, left.shift()); await page.context().close(); }));
}

/** Stops at evenly spaced heights on the page and compares the colour of every line of words with what is drawn behind it. */
async function legible(label, options, count) {
  const probe = await open('/?hold', options), high = await probe.evaluate(() => document.documentElement.scrollHeight - innerHeight);
  await probe.context().close();
  const poor = [], tried = { lines: 0 };
  await share(Array.from({ length: count }, (_, i) => Math.round((high * i) / (count - 1))), 3, async () => { const p = await open('/?hold', options); await p.addStyleTag({ content: SETTLE }); return p; }, async (page, y) => {
    await stand(page, y);
    const lines = await page.evaluate(() => {
      const out = [], menu = document.querySelector('[data-nav]').getBoundingClientRect().bottom + 34, walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      const cut = parseFloat(document.querySelector('.svc-panel').style.maskImage.match(/([\d.]+)px/)?.[1] ?? NaN), top = document.querySelector('.svc-panel').getBoundingClientRect().top;
      while (walk.nextNode()) {
        const el = walk.currentNode.parentElement, s = getComputedStyle(el), text = walk.currentNode.data.trim();
        if (!text || s.visibility === 'hidden' || el.closest('.nav, .readout, .sr-only, .skip, .footer-mark, noscript, script, style, .btn')) continue;
        let seen = 1; for (let e = el; e; e = e.parentElement) seen *= +getComputedStyle(e).opacity;
        if (seen < 0.9) continue;
        const range = document.createRange(); range.selectNodeContents(walk.currentNode);
        for (const r of range.getClientRects()) {
          if (r.width < 4 || r.top < menu || r.bottom > innerHeight) continue;
          // where night crosses the key, each copy is only seen on its own side
          const twin = el.closest('.svc-twin'), key = el.closest('.svc-panel');
          if (key && !Number.isNaN(cut) && (twin ? r.top < top + cut : r.bottom > top + cut)) continue;
          out.push({ text: text.slice(0, 40), x: r.left, y: r.top, w: r.width, h: r.height, colour: s.color.match(/[\d.]+/g).slice(0, 3).map(Number), large: parseFloat(s.fontSize) >= 24 });
        }
      }
      return out;
    });
    await page.evaluate(() => { document.querySelector('main').style.visibility = document.querySelector('.footer').style.visibility = document.querySelector('.place').style.visibility = 'hidden'; });
    const shot = (await page.screenshot({ type: 'png' })).toString('base64');
    await page.evaluate(() => { document.querySelector('main').style.visibility = document.querySelector('.footer').style.visibility = document.querySelector('.place').style.visibility = ''; });
    const result = await page.evaluate(async ({ png, list }) => {
      const img = new Image(); img.src = `data:image/png;base64,${png}`; await img.decode();
      const c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true }), k = img.width / innerWidth; c.width = img.width; c.height = img.height; g.drawImage(img, 0, 0);
      const lin = (v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4), lum = (r, gg, b) => 0.2126 * lin(r) + 0.7152 * lin(gg) + 0.0722 * lin(b);
      return list.map((t) => {
        const d = g.getImageData(Math.max(0, t.x * k), t.y * k, Math.max(1, t.w * k), Math.max(1, t.h * k)).data, own = lum(...t.colour), all = [];
        for (let i = 0; i < d.length; i += 16) { const l = lum(d[i], d[i + 1], d[i + 2]); all.push((Math.max(l, own) + 0.05) / (Math.min(l, own) + 0.05)); }
        all.sort((a, b) => a - b);
        return { ...t, low: all[Math.floor(all.length * 0.05)] };
      });
    }, { png: shot, list: lines });
    tried.lines += result.length;
    for (const t of result) if (t.low < (t.large ? 3 : 4.5)) poor.push(`${t.low.toFixed(1)} "${t.text}" at ${y}`);
  });
  ok(tried.lines > 60 && !poor.length, `${label}: ${tried.lines} lines of words, read at ${count} heights, all keep their contrast${poor.length ? `; not: ${poor.slice(0, 12).join('; ')}${poor.length > 12 ? ` and ${poor.length - 12} more` : ''}` : ''}`);
}

const parts = {
  // how finely the map is drawn, on machines that are only sums: the milliseconds a frame takes to draw, and the
  // shortest wait between frames that the screen or the browser allows
  async pace() {
    const text = fs.readFileSync(new URL('../public/map/pace.js', import.meta.url), 'utf8'), { Pace } = await import(`data:text/javascript,${encodeURIComponent(text)}`), tick = 1000 / 60;
    const run = (finest, seconds, cost, beat = tick) => {
      const pace = new Pace(finest); let t = 0, less = 0, late = 0;
      while (t < seconds * 1000) {
        const wait = Math.max(beat, Math.ceil(cost(pace, t) / tick) * tick);
        t += wait; if (pace.step) less += wait; if (t > (seconds - 5) * 1000) late = Math.max(late, wait);
        if (pace.after(wait) === 'hopeless') return { stopped: t / 1000 };
      }
      return { dpr: pace.dpr, less: less / 1000, late };
    };
    const loading = run(2, 12, (p, t) => (t < 3000 && Math.floor(t / 50) % 4 === 0 ? 140 : 6));
    ok(loading.dpr === 2 && !loading.less, 'hitches while the page loads leave the drawing as it is');
    const held = run(2, 12, () => 6, 2 * tick);
    ok(held.dpr === 2 && held.less < 1, `a browser that allows thirty frames a second gets the finest drawing (${held.less.toFixed(1)} s without it)`);
    const busy = run(2, 20, (p, t) => (t < 4000 ? 55 : 6));
    ok(busy.dpr === 2, `after a slow start the finest drawing comes back (${busy.less.toFixed(1)} s without it)`);
    const weak = run(2, 60, (p) => 3 + 9 * p.dpr ** 2);
    ok(weak.dpr >= 1 && weak.dpr < 2 && weak.late <= 2 * tick, `a weak graphics chip gets fewer points, and keeps up (${weak.dpr} for each pixel)`);
    const old = run(1, 30, (p) => (p.loose ? 40 : 60));
    ok(old.dpr === 1, 'an old machine keeps the map');
    const none = [1, 2].map((finest) => run(finest, 30, () => 300).stopped);
    ok(none[0] < 3 && none[1] < 6, `a machine that cannot draw it is told so (after ${none.map((s) => s?.toFixed(1)).join(' and ')} s)`);
  },

  // every landscape on the page is drawn, and the live loop runs through the opening to the coast
  async map() {
    const page = await open('/?hold');
    await page.addStyleTag({ content: SETTLE });
    const stops = await page.evaluate(() => window.__map.page.stops.map((s) => ({ id: s.plate.id, y: (s.top + s.end) / 2 - innerHeight / 2 }))), seen = [];
    for (const { id, y } of stops) {
      await stand(page, y);
      seen.push([id, await page.evaluate(() => {
        // how much the picture varies: a landscape that did not arrive is one flat colour
        window.__map.paint(3);
        const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = 160; c.height = 100; g.drawImage(document.querySelector('#map canvas'), 0, 0, 160, 100);
        const d = g.getImageData(0, 0, 160, 100).data; let a = 0, b = 0; const n = d.length / 4;
        for (let i = 0; i < d.length; i += 4) { const v = (d[i] + d[i + 1] + d[i + 2]) / 3; a += v; b += v * v; }
        return Math.sqrt(b / n - (a / n) ** 2);
      })]);
    }
    ok(seen.length === 11 && seen.every(([, v]) => v > 1.2), `every landscape is drawn (${seen.map(([id, v]) => `${id} ${v.toFixed(0)}`).join(', ')})`);
    await page.context().close();
    const live = await open('/?map', { viewport: { width: 900, height: 560 } });
    await live.waitForFunction(() => window.__map.state().drawn > 2, null, { timeout: 60000 });
    ok(await live.evaluate(() => !!window.__map.state().opening && document.documentElement.classList.contains('has-map')), 'the page opens on the name');
    await live.evaluate(() => scrollTo({ top: innerHeight * 1.2, behavior: 'instant' }));
    ok(await live.waitForFunction(() => !window.__map.state().opening, null, { timeout: 60000 }).then(() => true, () => false), 'scrolling on ends the opening');
    await live.context().close();
  },

  // the words can be read wherever the reader stops: their colour is compared with what is drawn behind them
  words: () => legible('wide', {}, 40),
  lowwords: () => legible('low window', { viewport: { width: 1180, height: 600 } }, 40),
  phonewords: () => legible('phone', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }, 36),

  // the page itself: menu, key, office hours, copy button, terms, fonts
  async page() {
    const page = await open('/?hold');
    await page.addStyleTag({ content: SETTLE });
    await page.evaluate(() => { const s = document.querySelectorAll('.svc-step')[0]; scrollTo(0, s.getBoundingClientRect().top + scrollY); });
    await page.waitForTimeout(150);
    await page.click('.svc-panel:not(.svc-twin) .svc:nth-child(3) button');
    await page.waitForTimeout(900);
    const key = await page.evaluate(() => ({ now: [...document.querySelectorAll('.svc-panel:not(.svc-twin) .svc')].map((l) => l.classList.contains('is-now')).indexOf(true), said: document.querySelector('.svc-panel [aria-current="true"]')?.innerText.trim() }));
    ok(key.now === 2 && key.said === 'Programme Management', `the key brings a discipline up (${key.now + 1}, "${key.said}")`);
    await page.evaluate(() => { const s = document.querySelectorAll('.svc-step')[4]; scrollTo(0, s.getBoundingClientRect().top + scrollY - innerHeight / 2); });
    await page.waitForTimeout(100);
    await stand(page, await page.evaluate(() => scrollY));
    ok(await page.evaluate(() => getComputedStyle(document.querySelector('.svc-twin')).visibility === 'visible' && !!document.querySelector('.svc-panel').style.maskImage), 'night crosses the key in two tones');
    const marks = [];
    for (const id of ['practice', 'services', 'process', 'clients', 'contact']) { await page.evaluate((i) => document.getElementById(i).scrollIntoView({ block: 'start' }), id); await page.waitForTimeout(120); marks.push(await page.evaluate(() => document.querySelector('.nav-links [aria-current]')?.hash)); }
    ok(marks.join() === '#practice,#services,#process,#clients,#contact', `the menu marks where the reader is (${marks.join(' ')})`);
    const office = await page.textContent('[data-office]');
    ok(/Open now|Closed/.test(office), `office status: "${office.trim()}"`);
    await page.click('[data-copy]');
    await page.waitForTimeout(200);
    const said = await page.textContent('.copy-status');
    ok(/Copied|contact@skystone\.co/.test(said), `copy address answers "${said}"`);
    const text = await page.evaluate(() => `${document.body.innerText} ${document.head.innerHTML}`);
    const hits = banned.filter((w) => new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\b|$)`, 'i').test(text));
    ok(!hits.length, `no retired or excluded terms on the page (${banned.length} checked${hits.length ? `: ${hits.join(', ')}` : ''})`);
    const fonts = await page.evaluate(() => [...new Set([...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family.replace(/"/g, '')))]);
    ok(['Geist', 'Libre Caslon Display'].every((f) => fonts.includes(f)), `fonts loaded: ${fonts.join(', ')}`);
    ok(await page.evaluate(() => JSON.parse(document.querySelector('script[type="application/ld+json"]').textContent).legalName === 'Skystone Partners L.L.C-FZ'), 'structured data reads');
    const heads = await page.evaluate(() => [...document.querySelectorAll('h1, h2, h3')].filter((h) => !h.closest('[aria-hidden]')).map((h) => +h.tagName[1]));
    ok(heads.filter((h) => h === 1).length === 1 && heads.every((h, i) => !i || h - heads[i - 1] <= 1), 'one main heading, and no level skipped');
    await page.context().close();
    const wide = [];
    for (const [width, height] of [[1024, 700], [1280, 640], [1920, 1080], [2560, 1080]]) { const p = await open('/?hold', { viewport: { width, height } }); wide.push([width, await p.evaluate(() => { const panel = document.querySelector('.svc-panel').getBoundingClientRect(), stage = document.querySelector('.svc-stage').getBoundingClientRect(); return [document.documentElement.scrollWidth - innerWidth, Math.round(panel.height), Math.round(stage.height - 64)]; })]); await p.context().close(); }
    ok(wide.every(([, [over, need, room]]) => over <= 0 && need <= room), `nothing spills over at any width (${wide.map(([w, [o, n, r]]) => `${w}: ${o}, key ${n} of ${r}`).join('; ')})`);
  },

  // a link puts the reader in front of the words, clear of the menu, whatever the shape of the window
  async links() {
    for (const [width, height] of [[1440, 900], [1180, 600], [820, 1180], [390, 844], [360, 640]]) {
      const page = await open('/?hold', { viewport: { width, height } }), poor = [];
      await page.addStyleTag({ content: SETTLE });
      for (const id of ['practice', 'services', 'process', 'clients', 'contact']) {
        await page.evaluate((i) => document.getElementById(i).scrollIntoView(), id);
        await page.waitForTimeout(60);
        const at = await page.evaluate((i) => {
          const box = (e) => e.getBoundingClientRect(), all = document.getElementById(i), seen = (q) => [...all.querySelectorAll(q)].find((e) => box(e).height && !e.closest('.svc-twin'));
          return { menu: box(document.querySelector('.wordmark')).bottom, from: box(seen('.kicker')).top, to: box(seen('h2')).bottom, rules: i === 'process' ? box(seen('.stage')).top : null, button: i === 'contact' ? box(seen('.btn')).bottom : null };
        }, id);
        if (at.from < at.menu + 4 || at.to > height * 0.62 || (at.rules && at.rules < at.to + 6) || (at.button && at.button > height)) poor.push(`${id} ${JSON.stringify(at)}`);
      }
      ok(!poor.length, `at ${width} by ${height} every link lands on its words${poor.length ? `; not: ${poor.join('; ')}` : ''}`);
      await page.context().close();
    }
  },

  // phones: the menu, the one-column flow, nothing wider than the screen
  async phone() {
    const page = await open('/?hold', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    await page.tap('.nav-menu');
    await page.waitForTimeout(400);
    ok(await page.getAttribute('.nav-menu', 'aria-expanded') === 'true', 'the menu opens');
    await page.tap('.nav-links a[href="#process"]');
    await page.waitForTimeout(900);
    ok(await page.getAttribute('.nav-menu', 'aria-expanded') === 'false' && await page.evaluate(() => scrollY > 1000), 'the menu closes and goes there');
    await page.context().close();
    for (const width of [320, 360, 390, 820]) {
      const p = await open('/?hold', { viewport: { width, height: 800 }, isMobile: true, hasTouch: true });
      const over = await p.evaluate(() => [...document.querySelectorAll('main *, footer *, .nav *')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.right > innerWidth + 1 || r.left < -1) && getComputedStyle(e).visibility !== 'hidden' && !e.closest('.footer-mark, .sr-only'); }).map((e) => e.className || e.tagName));
      ok(!over.length, `nothing is wider than a ${width}px screen${over.length ? `: ${[...new Set(over)].join(', ')}` : ''}`);
      await p.context().close();
    }
  },

  // reduced motion, no WebGL, no JavaScript
  async still() {
    // every frame is held up for a fifth of a second
    const slow = await open('/robots.txt', { viewport: { width: 900, height: 560 } });
    await slow.addInitScript(() => { const next = window.requestAnimationFrame.bind(window); window.requestAnimationFrame = (f) => next((t) => { const until = performance.now() + 200; while (performance.now() < until); f(t); }); });
    await slow.goto(BASE, { waitUntil: 'load' });
    const gave = await slow.waitForFunction(() => document.documentElement.classList.contains('has-stills'), null, { timeout: 25000 }).then(() => true, () => false);
    ok(gave, 'a machine too slow for the map is given the pictures');
    await slow.context().close();
    const calm = await open('/?map', { viewport: { width: 900, height: 560 }, reducedMotion: 'reduce' });
    await calm.waitForFunction(() => window.__map.state().drawn > 0, null, { timeout: 60000 });
    await calm.waitForTimeout(2500);
    const one = await calm.evaluate(() => window.__map.state()); await calm.waitForTimeout(1200); const two = await calm.evaluate(() => window.__map.state());
    ok(!one.opening && one.drawn === two.drawn, `with reduced motion the map holds still (${one.drawn} frames, then ${two.drawn - one.drawn} more)`);
    await calm.context().close();
    const plain = await launch({ args: ['--disable-webgl', '--disable-webgl2', '--disable-3d-apis'] }), page = await open('/', {}, plain);
    await page.waitForFunction(() => document.documentElement.classList.contains('has-stills'), null, { timeout: 20000 });
    await page.evaluate(() => scrollTo({ top: document.querySelector('#clients').offsetTop + innerHeight * 0.4, behavior: 'instant' }));
    await page.waitForTimeout(900);
    const shown = await page.evaluate(() => [...document.querySelectorAll('.still')].filter((d) => +d.style.opacity === 1).map((d) => [d.dataset.still, d.firstChild.complete && d.firstChild.naturalWidth > 0]));
    ok(shown.length === 1 && shown[0][0] === 'print' && shown[0][1], `without WebGL a picture takes its place (${shown.join('; ')})`);
    await plain.close();
    const bare = await open('/', { javaScriptEnabled: false }), words = await bare.innerText('body');
    ok(['from the first question to delivery', 'Hold-period analysis', 'Research, position papers', 'Hands-on support', 'contact@skystone.co', 'not a regulated financial advisor'].every((w) => words.includes(w)), 'without JavaScript every section can be read');
    await bare.context().close();
  },

  // the small pages, and that everything the site points at is there
  async pages() {
    const page = await open('/?hold'), wanted = new Set();
    const collect = async () => (await page.evaluate(() => [...document.querySelectorAll('[href], [src]')].map((e) => e.getAttribute('href') || e.getAttribute('src')))).filter((u) => u.startsWith('/')).forEach((u) => wanted.add(u));
    await collect();
    const legal = await page.goto(`${BASE}/privacy/`), title = await page.textContent('h1');
    ok(legal.status() === 200 && /Privacy/.test(title), `privacy page (${legal.status()}, "${title.trim()}")`);
    await collect();
    const none = await page.goto(`${BASE}/no-such-page`);
    ok(none.status() === 404 && /isn’t here/.test(await page.textContent('h1')), `unknown addresses are a 404 (${none.status()})`);
    await collect();
    const missing = [];
    for (const u of [...wanted, '/map/og.jpg', '/robots.txt', '/sitemap.xml']) { const r = await page.request.get(BASE + u); if (!r.ok()) missing.push(`${u} ${r.status()}`); }
    ok(!missing.length, `all ${wanted.size + 3} files the pages point at are there${missing.length ? `; not: ${missing.join(', ')}` : ''}`);
    await page.context().close();
  },
};

for (const name of named.length ? named : Object.keys(parts)) await parts[name]();
await browser.close();
await server.close();
console.log(errors.length ? `page errors:\n${[...new Set(errors)].join('\n')}` : 'no page errors');
if (failed || errors.length) process.exit(1);
