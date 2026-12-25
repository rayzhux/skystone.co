// Render the still images of the artwork from the artwork itself: the social card, and the two posters that stand in
// for it in browsers where it cannot run. All three are the same stone at the same hour, just before sunset. The
// home-screen icon is made here too, from favicon.svg.
//
// Usage: node tools/stills.mjs [name ...]      renders all of them, or only the named ones
import fs from 'node:fs';
import path from 'node:path';
import { PUBLIC, base, launch, openArt, show } from './lib.mjs';

const QUERY = 'nointro&seed=58&h=17.35';
const JOBS = [
  { name: 'og', size: [1200, 630], hide: 'display: none' },
  { name: 'poster', size: [1620, 1080], hide: 'visibility: hidden' },
  { name: 'poster-tall', size: [414, 896], scale: 2, hide: 'visibility: hidden' },
];
const ICON = 'apple-touch-icon';

const only = process.argv.slice(2);
const jobs = JOBS.filter((j) => !only.length || only.includes(j.name)), icon = !only.length || only.includes(ICON);
if (!jobs.length && !icon) { console.error(`no such image: ${only.join(', ')}`); process.exit(1); }

const server = await base(process.env.BASE);
const browser = await launch();
for (const { name, size: [width, height], scale = 1, hide } of jobs) {
  const { page, context } = await openArt(browser, server.url, { query: QUERY, viewport: { width, height }, deviceScaleFactor: scale });
  // the posters keep the space the headline takes, so the stone behind it stays dark enough to read on
  await page.addStyleTag({ content: `.bar, .sun, .hero-foot { display: none !important; } .hero-head { ${hide} !important; } .pale { margin-top: 400px; }` });
  await page.evaluate(() => window.__art.layout());
  await show(page, 0, 4);
  const out = path.join(PUBLIC, 'art', `${name}.jpg`);
  await page.screenshot({ path: out, type: 'jpeg', quality: 82 });
  console.log(`${name.padEnd(12)} ${width * scale}x${height * scale}  ${Math.round(fs.statSync(out).size / 1024)} KB`);
  await context.close();
}
if (icon) {
  const page = await browser.newPage({ viewport: { width: 180, height: 180 } });
  const svg = fs.readFileSync(path.join(PUBLIC, 'favicon.svg'), 'utf8').replace(' rx="14"', '');   // phones round the corners themselves
  await page.setContent(`<style>body { margin: 0 } svg { display: block; width: 180px }</style>${svg}`);
  await page.screenshot({ path: path.join(PUBLIC, `${ICON}.png`) });
  console.log(`${ICON}  180x180`);
}
await browser.close();
await server.close();
