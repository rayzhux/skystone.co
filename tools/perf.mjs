// Render cost of the artwork at each part of the page, in milliseconds per frame (GPU-synchronised), for three
// device profiles. The frame budget is 16.7 ms; the page also draws fewer pixels of its own accord when frames run long.
//
// Usage: node tools/perf.mjs [base-url]
import { base, launch, openArt, show } from './lib.mjs';

const PARTS = [['the slab', 0], ['practice', '#practice'], ['Hold', '#investment-advisory'], ['Comb', '#management-consulting'], ['Conduct', '#programme-management'], ['Set', '#implementation-oversight'], ['Look', '#strategic-insights'], ['process', '#process'], ['clients', '#clients'], ['contact', '#contact']];
const PROFILES = [
  { name: 'laptop (Retina)', viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 },
  { name: 'desktop 1080p', viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 },
  { name: 'phone', viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
];
const FRAMES = +(process.env.FRAMES || 20);

const server = await base(process.argv[2]);
const browser = await launch();
for (const { name, ...opts } of PROFILES) {
  const { page, context } = await openArt(browser, server.url, { query: 'nointro&seed=7&h=16.9', ...opts });
  const out = [];
  let size = '';
  for (const [part, where] of PARTS) {
    await show(page, where, 6);
    const r = await page.evaluate((n) => {
      const { ctx, step } = window.__art, gl = ctx.gl, px = new Uint8Array(4);
      const wait = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      step(2, 1 / 60); wait();
      const t = performance.now();
      for (let i = 0; i < n; i++) { step(1, 1 / 60); wait(); }
      return { ms: (performance.now() - t) / n, size: `${gl.canvas.width}x${gl.canvas.height}` };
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
