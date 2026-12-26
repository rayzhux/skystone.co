// Shared plumbing for the tools: a static server for public/ and a headless Chromium with the real GPU on,
// so WebGL renders exactly as it does in a browser.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const PUBLIC = path.join(ROOT, 'public');

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.json': 'application/json',
  '.xml': 'application/xml', '.txt': 'text/plain',
};

/** Serve public/ the way the Worker does (index.html for directories, 404.html for misses), without caching. */
export function startServer(port = 0) {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      let file = path.join(PUBLIC, decodeURIComponent(req.url.split('?')[0]));
      if (!file.startsWith(PUBLIC)) { res.writeHead(403); res.end(); return; }
      if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
      fs.readFile(file, (err, data) => {
        if (err) {
          res.writeHead(404, { 'Content-Type': TYPES['.html'] });
          res.end(fs.readFileSync(path.join(PUBLIC, '404.html')));
          return;
        }
        res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
        res.end(data);
      });
    });
    server.listen(port, '127.0.0.1', () => resolve({ server, url: `http://127.0.0.1:${server.address().port}` }));
  });
}

/** A base URL to work against: the one given, or a throwaway local server for public/. */
export async function base(given) {
  if (given) return { url: given.replace(/\/$/, ''), close: async () => {} };
  const { server, url } = await startServer(0);
  return { url, close: () => new Promise((r) => server.close(r)) };
}

/** Playwright is deliberately not a project dependency (CI never needs it). */
export function playwright() {
  const require = createRequire(import.meta.url);
  for (const id of [process.env.PLAYWRIGHT_PATH, 'playwright', 'playwright-core'].filter(Boolean)) {
    try { return require(id); } catch { /* try the next one */ }
  }
  console.error('These tools need Playwright:\n  npm i --no-save playwright && npx playwright install chromium\n(or set PLAYWRIGHT_PATH to an existing install)');
  process.exit(1);
}

export function launch({ args = [] } = {}) {
  // without a GPU (a container, say) the software renderer draws the same picture, slowly
  const gpu = process.env.SOFTWARE_GL ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
    : process.platform === 'darwin' ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist']
    : ['--enable-gpu', '--ignore-gpu-blocklist'];
  // CHROMIUM_PATH points at a specific Chromium build when Playwright's default one is not installed
  return playwright().chromium.launch({ headless: true, args: [...gpu, ...args], executablePath: process.env.CHROMIUM_PATH || undefined });
}

/**
 * Open a page of the site with the stone's clock in our hands (`?stepped`, see docs/STONE.md): nothing moves until
 * `window.__stone.step(frames, seconds)` is called. `query` sets the hour, the cut and so on.
 */
export async function openStone(browser, url, { path: at = '/', query = 'nointro&h=16.6', errors = null, ...context } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, ...context });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => (errors ? errors.push(e.message) : console.error('pageerror:', e.message)));
  // browsers only warn about mistakes in WebGL calls
  page.on('console', (m) => { if (m.type() === 'error' || /GL_INVALID|INVALID_(OPERATION|VALUE|ENUM)/.test(m.text())) { if (errors) errors.push(m.text()); else console.error(m.text()); } });
  await page.goto(`${url}${at}?stepped&${query}`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__stone, null, { timeout: 60000 });
  await page.addStyleTag({ content: '.stage canvas { transition: none !important; }' });   // or a picture taken at once would catch it fading in
  await page.evaluate(async () => { await document.fonts.ready; window.__stone.layout(); });
  return { page, context: ctx };
}

/** Put an element (or a distance down the page) `offset` px under the top of the screen, and step the clock. */
export async function show(page, where = 0, { offset = 0, frames = 3, dt = 1 / 30 } = {}) {
  await page.evaluate(({ where, offset }) => {
    const el = typeof where === 'string' ? document.querySelector(where) : null;
    scrollTo({ top: (el ? el.getBoundingClientRect().top + scrollY : where) - offset, behavior: 'instant' });
  }, { where, offset });
  await page.evaluate(({ frames, dt }) => window.__stone.step(frames, dt), { frames, dt });
}
