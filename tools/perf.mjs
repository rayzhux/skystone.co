// What the map costs to draw, in milliseconds a frame, for three kinds of screen: every landscape on its own, and the
// two places where an edge between paper and night needs two landscapes at once. The graphics card is waited for, so
// the figures are the whole cost. A smooth page has 16.7 ms; the page also lowers its own resolution when frames run
// long.
//
//   node tools/perf.mjs [base-url] [laptop] [desktop] [phone]      (all three by default)
import { base, launch } from './lib.mjs';

const SCREENS = {
  laptop: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 },
  desktop: { viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 },
  phone: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
};
const asked = process.argv.slice(2), address = asked.find((a) => /^https?:/.test(a)), only = asked.filter((a) => SCREENS[a]);

const server = await base(address), browser = await launch();
for (const [name, screen] of Object.entries(SCREENS).filter(([k]) => !only.length || only.includes(k))) {
  const context = await browser.newContext(screen), page = await context.newPage();
  await page.goto(`${server.url}/?hold`, { waitUntil: 'load' });
  await page.addStyleTag({ content: 'html { scroll-behavior: auto !important; }' });
  await page.waitForFunction(() => window.__map?.page.stops.length, null, { timeout: 60000 });
  const places = await page.evaluate(() => {
    const { stops, runs, vh } = window.__map.page;
    return [...stops.map((s) => [s.plate.id, (s.top + s.end - vh) / 2]), ...runs.slice(1).map((r) => [`edge to ${stops[r.from].plate.id}`, stops[r.from].top - vh / 2])];
  });
  const results = [];
  for (const [place, top] of places) {
    await page.evaluate((y) => scrollTo(0, y), top);
    await page.waitForFunction(() => window.__map.ready(), null, { timeout: 60000 });
    const ms = await page.evaluate(() => {
      const map = window.__map, gl = map.engraver.gl, point = new Uint8Array(4), wait = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, point);
      map.paint(1); wait();                                                // the first frame also makes the landscape
      const start = performance.now();
      let n = 0;
      do { map.paint(1 + ++n / 60); wait(); } while (n < 40 && performance.now() - start < 400);
      return (performance.now() - start) / n;
    });
    results.push([place, ms]);
  }
  const size = await page.evaluate(() => { const c = window.__map.engraver.gl.canvas; return `${c.width} × ${c.height}`; }), all = results.map((r) => r[1]);
  console.log(`${name}, ${size}: ${(all.reduce((a, b) => a + b, 0) / all.length).toFixed(1)} ms on average, ${Math.max(...all).toFixed(1)} at worst`);
  console.log(`  ${results.map(([place, ms]) => `${place} ${ms.toFixed(1)}`).join(' · ')}`);
  await context.close();
}
await browser.close();
await server.close();
