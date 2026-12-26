// Render the still pictures from the stone itself: the ones that stand in for it where WebGL cannot run, the social
// card and the home-screen icon. All are cut from the same stone, late in the afternoon.
//
// Usage: node tools/stills.mjs [name ...]      renders all of them, or only the named ones
import fs from 'node:fs';
import path from 'node:path';
import { PUBLIC, base, launch, openStone, show } from './lib.mjs';

const H = 'nointro&h=15.4';
const SERVICES = ['investment-advisory', 'management-consulting', 'programme-management', 'implementation-oversight', 'strategic-insights'];
const only = process.argv.slice(2), wanted = (name) => !only.length || only.includes(name);

const server = await base(process.env.BASE);
const browser = await launch();
const BARE = 'body > *:not(.stage), body > *:not(.stage) * { visibility: hidden !important; transition: none !important; }';
fs.mkdirSync(path.join(PUBLIC, 'stills'), { recursive: true });

async function shoot(page, name, clip, quality = 80) {
  const out = path.join(PUBLIC, name);
  await page.screenshot({ path: out, clip, ...(name.endsWith('.png') ? {} : { type: 'jpeg', quality }) });
  console.log(`${name.padEnd(40)} ${Math.round(clip.width)}x${Math.round(clip.height)}  ${Math.round(fs.statSync(out).size / 1024)} KB`);
}
const box = (page, sel, n = 0) => page.evaluate(({ sel, n }) => { const r = document.querySelectorAll(sel)[n].getBoundingClientRect(); return { x: r.left, y: r.top, width: r.width, height: r.height }; }, { sel, n });

// the slabs, without their words
const slabs = ['wall', 'horizon', 'reception', ...SERVICES].filter(wanted);
if (slabs.length) {
  const { page, context } = await openStone(browser, server.url, { query: H, viewport: { width: 1280, height: 860 }, deviceScaleFactor: 1.5 });
  await page.addStyleTag({ content: BARE });
  if (wanted('wall')) { await show(page, 0, { frames: 6 }); await shoot(page, 'stills/wall.jpg', await box(page, '[data-stone="wall"]')); }
  if (SERVICES.some(wanted)) {
    await show(page, '.disciplines', { offset: 120, frames: 6 });
    for (const [i, name] of SERVICES.entries()) if (wanted(name)) await shoot(page, `stills/${name}.jpg`, await box(page, '[data-stone="slab"]', i));
  }
  if (wanted('horizon')) {
    await show(page, '#process', { offset: -430, frames: 6 });
    const a = await box(page, '[data-stone="stage"]', 0), b = await box(page, '[data-stone="stage"]', 3);
    await shoot(page, 'stills/horizon.jpg', { x: a.x, y: a.y, width: b.x + b.width - a.x, height: a.height });
  }
  if (wanted('reception')) {
    await show(page, '#contact', { frames: 6 });
    const r = await box(page, '[data-stone="reception"]');
    await shoot(page, 'stills/reception.jpg', { ...r, height: Math.min(r.height, 860) }, 76);
  }
  await context.close();
}

// the social card: the opening, with the name where the bar would be
if (wanted('og')) {
  const { page, context } = await openStone(browser, server.url, { query: 'nointro&h=16.6', viewport: { width: 1200, height: 630 } });
  await page.addStyleTag({ content: `
    .links, .bar-cta, .menu, .hour, .actions, .eyebrow { display: none !important; }
    .bar { position: absolute !important; height: 150px !important; background: none !important; }
    .bar .mark { font-size: 38px; }
    .hero { min-height: 630px; padding: 64px 0 60px !important; justify-content: flex-end !important; }
    h1 { font-size: 51px !important; }
    .wall { top: 0 !important; height: 440px !important; }` });
  await page.evaluate(() => window.__stone.layout());
  await show(page, 0, { frames: 6 });
  await shoot(page, 'stills/og.jpg', { x: 0, y: 0, width: 1200, height: 630 }, 86);
  await context.close();
}

// the icon for a phone's home screen: the foot of the wall, square
if (wanted('icon')) {
  const { page, context } = await openStone(browser, server.url, { query: H, viewport: { width: 1280, height: 860 } });
  await page.addStyleTag({ content: `${BARE} .wall { height: 300px !important; } .stage canvas { filter: none; }` });
  await page.evaluate(() => window.__stone.layout());
  await show(page, 0, { frames: 6 });
  const r = await box(page, '[data-stone="wall"]');
  await shoot(page, 'apple-touch-icon.png', { x: Math.round(r.x + r.width * 0.55), y: Math.round(r.y + r.height - 180), width: 180, height: 180 });
  await context.close();
}
await browser.close();
await server.close();
