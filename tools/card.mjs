// Renders the pictures that other places show for the site: public/og.jpg, the card for shared links, and
// public/apple-touch-icon.png. The card is the opening of the page itself, at sunset.
//
// Usage: node tools/card.mjs
import fs from 'node:fs';
import path from 'node:path';
import { PUBLIC, base, launch, open } from './lib.mjs';

const server = await base();
const browser = await launch();
{
  const { page } = await open(browser, `${server.url}/`, { hold: true, query: 'sun=2', viewport: { width: 1200, height: 630 } });
  await page.addStyleTag({ content: '.nav-links, .nav-cta, .nav-sound, .nav-menu, .hint, .hero-sky { visibility: hidden !important }' });
  await page.evaluate(() => window.__skystone.run(6.5));
  await page.screenshot({ path: path.join(PUBLIC, 'og.jpg'), type: 'jpeg', quality: 90 });
}
{
  // phones round the corners themselves
  const svg = fs.readFileSync(path.join(PUBLIC, 'favicon.svg'), 'utf8').replace(/ rx="\d+"/, '');
  const page = await browser.newPage({ viewport: { width: 180, height: 180 } });
  await page.setContent(`<style>body { margin: 0 } svg { display: block; width: 180px; height: 180px }</style>${svg}`);
  await page.screenshot({ path: path.join(PUBLIC, 'apple-touch-icon.png') });
}
await browser.close();
await server.close();
console.log('og.jpg and apple-touch-icon.png written');
