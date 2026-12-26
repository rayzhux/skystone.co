// What one picture of the building costs, in milliseconds, at a few places down the page and for three devices.
// The budget is 16.7 ms; the page also lowers its resolution by itself while things move if pictures take too long.
//
// Usage: node tools/perf.mjs [base-url]
import { base, launch } from './lib.mjs';

const PLACES = ['.hero', '.hall', '.facts-wall', '.doors', '.dial', '#clients', '.court'];
const DEVICES = [
  { name: 'laptop (Retina)', viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 },
  { name: 'desktop 1080p', viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 },
  { name: 'phone', viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
];
const server = await base(process.argv[2]), browser = await launch();
for (const { name, ...opts } of DEVICES) {
  const page = await (await browser.newContext(opts)).newPage(); await page.goto(`${server.url}/?live&noon`, { waitUntil: 'load' });
  await page.waitForFunction(() => document.documentElement.classList.contains('built'), null, { timeout: 90000 });
  const cost = await page.evaluate(async ({ places, n }) => {
    const B = window.__building, S = B.S, gl = B.gl, px = new Uint8Array(4), out = {}; window.requestAnimationFrame = () => 0; document.documentElement.style.scrollBehavior = 'auto'; S.settled = true;
    for (const p of places) {
      const b = document.querySelector(p).getBoundingClientRect(); scrollTo(0, Math.max(0, b.top + scrollY + b.height / 2 - innerHeight / 2)); dispatchEvent(new Event('scroll'));
      for (let i = 0; i < 200 && S.rooms.some((r) => r.on && !r.room && r.box[1] < scrollY + innerHeight && r.box[3] > scrollY); i++) await new Promise((f) => setTimeout(f, 50));
      const t = B.timeAt(scrollY), once = (i) => { S.t = t + i * .002; B.picture(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); };
      once(0); const at = performance.now(); for (let i = 1; i <= n; i++) once(i); out[p] = +((performance.now() - at) / n).toFixed(1);
    }
    return out;
  }, { places: PLACES, n: process.env.SOFTWARE_GL ? 2 : 20 });
  console.log(name.padEnd(18), Object.entries(cost).map(([k, v]) => `${k} ${v}`).join('   '));
}
await browser.close(); await server.close();
