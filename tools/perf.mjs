// What the stone costs to draw at each part of the page, in milliseconds a frame (GPU-synchronised), for three kinds
// of device. The budget is 16.7 ms; the page also draws fewer pixels of its own accord when frames run long.
//
// Usage: node tools/perf.mjs [base-url]
import { base, launch, openStone, show } from './lib.mjs';

const PARTS = [['opening', 0], ['practice', '#practice'], ['opening out', '.disciplines', 500], ['services', '.disciplines', 200], ['process', '#process', -300], ['clients', '#clients'], ['contact', '#contact'], ['foot', 99999]];
const PROFILES = [
  { name: 'laptop (Retina)', viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 },
  { name: 'desktop 1080p', viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 },
  { name: 'phone', viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
];
const FRAMES = +(process.env.FRAMES || 20), ONLY = process.env.ONLY;

const server = await base(process.argv[2]);
const browser = await launch();
for (const { name, ...opts } of PROFILES.filter((p) => !ONLY || p.name.includes(ONLY))) {
  const { page, context } = await openStone(browser, server.url, opts);
  const out = [];
  let size = '';
  for (const [part, where, offset = 0] of PARTS) {
    await show(page, where, { offset, frames: 2 });
    const r = await page.evaluate((n) => {
      const c = document.getElementById('stone'), gl = c.getContext('webgl2'), px = new Uint8Array(4);
      const wait = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      window.__stone.fluid.push(0.4, 0.4, 0.45, 0.42, 1 / 60);        // so that the give in the stone is counted too
      window.__stone.step(1, 1 / 60); wait();
      const t = performance.now();
      for (let i = 0; i < n; i++) { window.__stone.step(1, 1 / 60); wait(); }
      return { ms: (performance.now() - t) / n, size: `${c.width}x${c.height}` };
    }, FRAMES);
    size = r.size;
    out.push([part, r.ms]);
  }
  const v = out.map(([, ms]) => ms);
  console.log(`${name.padEnd(16)} ${size.padEnd(10)} avg ${(v.reduce((a, b) => a + b, 0) / v.length).toFixed(1)} ms  worst ${Math.max(...v).toFixed(1)} ms`);
  console.log('  ' + out.map(([part, ms]) => `${part} ${ms.toFixed(1)}`).join(' · '));
  await context.close();
}
await browser.close();
await server.close();
