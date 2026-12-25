// Render cost of the film at a few moments, in milliseconds per frame (GPU-synchronised), for three kinds of device.
// The frame budget is 16.7 ms; the page also draws fewer pixels on its own when frames run long. Only the numbers from
// a machine with a GPU mean anything: without one this measures the processor.
//
// Usage: node tools/perf.mjs [base-url]
import { base, launch, openHeld } from './lib.mjs';

const MOMENTS = [0, 1, 2, 2.5, 3, 4, 5, 6, 7, 8, 8.5, 9, 10, 11, 12, 13, 14, 15];
const PROFILES = [
  { name: 'laptop (Retina)', w: 1440, h: 900, scale: 2, tier: 'high' },
  { name: 'desktop 1080p', w: 1920, h: 1080, scale: 1, tier: 'medium' },
  { name: 'phone', w: 390, h: 844, scale: 3, tier: 'low', isMobile: true, hasTouch: true },
];

const server = await base(process.argv[2]);
const browser = await launch();
for (const { name, ...profile } of PROFILES) {
  const { page, context } = await openHeld(browser, server.url, profile);
  const r = await page.evaluate((times) => {
    const { world, view, direct } = window.__world, { gl } = world, px = new Uint8Array(4), out = {};
    const draw = (t) => { world.render(direct(t, 12, view)); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); };
    let n = 0;
    for (const t of times) {
      draw(t);
      const from = performance.now();
      for (n = 0; n < 20 && performance.now() - from < 1500; n++) draw(t + n * 0.001);
      out[t] = +((performance.now() - from) / n).toFixed(1);
    }
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    return { size: world.size, out, gpu: gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER) };
  }, MOMENTS);
  const v = Object.values(r.out);
  if (name === PROFILES[0].name) console.log(r.gpu);
  console.log(`${name.padEnd(16)} ${r.size.join('x').padEnd(10)} ${profile.tier.padEnd(6)}  avg ${(v.reduce((a, b) => a + b, 0) / v.length).toFixed(1)} ms  worst ${Math.max(...v).toFixed(1)} ms`);
  console.log('  ' + Object.entries(r.out).sort((a, b) => a[0] - b[0]).map(([t, ms]) => `${t}: ${ms}`).join(' · '));
  await context.close();
}
await browser.close();
await server.close();
