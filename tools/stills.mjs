// Render the still images of the artwork from the artwork itself: the social card, and the two posters that stand in
// for it in browsers where it cannot run. All three are the same stone at the same hour, just before sunset.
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

const only = process.argv.slice(2);
const jobs = JOBS.filter((j) => !only.length || only.includes(j.name));
if (!jobs.length) { console.error(`no such image: ${only.join(', ')}`); process.exit(1); }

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
await browser.close();
await server.close();
