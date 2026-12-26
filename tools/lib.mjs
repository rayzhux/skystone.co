// Shared plumbing for the tools: a static server for public/ and a headless Chromium.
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
  '.xml': 'application/xml', '.txt': 'text/plain', '.bin': 'application/octet-stream',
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

/** Chromium with the real GPU on, so WebGL renders exactly as it does in a browser. On a machine without one, set
    SOFTWARE_GL=1: the pictures are the same, only slow. CHROMIUM_PATH points at a particular build. */
export function launch({ args = [] } = {}) {
  const gpu = process.env.SOFTWARE_GL ? ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
    : process.platform === 'darwin' ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist']
      : ['--enable-gpu', '--ignore-gpu-blocklist'];
  return playwright().chromium.launch({ headless: true, args: [...gpu, ...args], executablePath: process.env.CHROMIUM_PATH || undefined });
}

/** Opens a page with nothing on it but a canvas and the map's engine, for drawing plates of the atlas by themselves. */
export async function studio(browser, url) {
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.error('pageerror:', e.message));
  await page.goto(`${url}/robots.txt`);
  await page.evaluate(async () => {
    const [{ open }, { Engraver }, atlas, { smooth, mixView }, { readStars }] = await Promise.all(['gl', 'engraver', 'atlas', 'camera', 'sky'].map((m) => import(`/map/${m}.js`)));
    /** An engine with its own canvas. A coarser land gives calmer lines, which is what a very small picture needs. */
    const engine = (size) => {
      const canvas = document.createElement('canvas'), e = new Engraver(open(canvas), { size, mesh: size / 2 }), asked = {}, waiting = {};
      const worker = new Worker('/map/land.js', { type: 'module' });
      worker.onmessage = ({ data }) => { if (data.error) throw new Error(`${data.name}: ${data.error}`); e.addLand(data.name, data); waiting[data.name](); };
      const land = (name) => (asked[name] ||= new Promise((done) => { waiting[name] = done; worker.postMessage({ name, file: new URL(`/map/land/${name}.bin`, location.href).href, size, raise: name === 'name' }); }));
      return { canvas, e, land };
    };
    const engines = {};
    const plates = Object.fromEntries([...atlas.PLATES, atlas.OPENING].map((p) => [p.id, p]));
    /** Draws one plate and returns it as a picture. `over` changes its view, look, place on the page (0 to 1), or how its landscape is made. */
    window.draw = async ({ plate: id, w, h, dpr = 1, size = 1024, type = 'image/webp', quality = 0.8, over = {} }) => {
      const { canvas, e, land } = (engines[size] ||= engine(size));
      const plate = plates[id], tall = w < h * 0.8 ? w / h : 0, at = atlas.during(plate, over.at ?? 0.35, tall);
      let field = (tall && plate.tallField) || plate.field;
      if (over.recipe) { field = `${field} ${JSON.stringify(over.recipe)}`; e.define(field, { ...atlas.FIELDS[plate.field], ...over.recipe }); }
      const recipe = e.recipes[field] || atlas.FIELDS[field];
      e.define(field, recipe);
      if (recipe.land) await land(recipe.land); else await land('name');     // any land will do: the engine needs a height file to work on
      if (plate.look.stars && !e.heavens) e.addStars(await readStars(new URL('/map/land/stars.bin', location.href)), 5044);
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
      e.draw({ a: field, b: field, t: 0, view: { ...at.view, ...over.view }, look: { ...at.look, ...over.look }, time: 3, dpr, sidereal: over.sidereal ?? 5.2, flow: 0, glint: 0.9, quiet: over.quiet });
      return canvas.toDataURL(type, quality).split(',')[1];
    };
  });
  return { page, draw: async (job) => Buffer.from(await page.evaluate((j) => window.draw(j), job), 'base64') };
}
