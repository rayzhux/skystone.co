// What a frame costs, scene by scene: milliseconds of script to work out and draw its geometry, and how many vertices it
// comes to. The frame budget is 16.7 ms; the page lowers its resolution by itself where the graphics card is the slow part.
//
// Usage: node tools/perf.mjs [base-url]
import { base, launch, open } from './lib.mjs';

const MOMENTS = {
  hero: [0, 0.6, 0.9], headline: [0.1, 0.3, 0.6], lede: [0.3], terms: [0.5], facts: [0.5], services: [0.05, 0.15, 0.3, 0.45, 0.6, 0.72, 0.84, 0.97],
  process: [0.1, 0.25, 0.3, 0.6, 0.9], clients: [0.1, 0.3, 0.6, 0.95], contact: [0.4], end: [0.3, 1],
};
const PROFILES = [
  { name: 'desktop', viewport: { width: 1920, height: 1080 } },
  { name: 'phone', viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
];

const server = await base(process.argv[2]);
const browser = await launch();
for (const { name, ...options } of PROFILES) {
  const { page, context } = await open(browser, `${server.url}/`, { hold: true, ...options });
  const rows = await page.evaluate((moments) => {
    const S = window.__skystone, { stage } = S.kit, out = [];
    stage.end = () => {}; // the drawing itself is up to the graphics card
    S.run(3);
    for (const [scene, at] of Object.entries(moments)) {
      let worst = 0, vertices = 0;
      for (const p of at) {
        S.go(scene, p);
        S.run(0.6);
        const t = performance.now();
        S.run(1);
        worst = Math.max(worst, (performance.now() - t) / 60);
        vertices = Math.max(vertices, stage.n);
      }
      out.push(`  ${scene.padEnd(10)} ${worst.toFixed(2).padStart(5)} ms  ${String(vertices).padStart(6)} vertices`);
    }
    return out;
  }, MOMENTS);
  console.log(`${name}\n${rows.join('\n')}`);
  await context.close();
}
await browser.close();
await server.close();
