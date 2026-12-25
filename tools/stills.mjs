// Render the still pictures from the film itself: one per scene, in three shapes, for browsers that cannot or should
// not run it live, and the card that links show when they are shared.
//   public/stills/{wide,mid,tall}/<scene>.webp      the scene names are the data-still attributes in the pages
//   public/stills/{pano,full}/{hero,day}.webp       two more for the scenes that carry the name
//   public/stills/og.jpg                            1200 x 630
//
// Usage: node tools/stills.mjs [shape ...] [scene ...]     everything, or only the named shapes and scenes
import fs from 'node:fs';
import path from 'node:path';
import { PUBLIC, base, launch, openHeld } from './lib.mjs';

// drawn for a small window and enlarged, so that the picture leaves room for the words of small windows too
const SHAPES = { pano: [1200, 649, 1.5], wide: [1200, 750, 1.5], full: [960, 800, 1.5], mid: [800, 1000, 1.5], tall: [450, 930, 2] };
const EXTRA = ['pano', 'full'];
const SECONDS = 12; // on the clock of everything that moves by itself

// the scenes of every page, and the film time each one rests on
const scenes = new Map();
for (const file of ['index.html', '404.html', 'privacy/index.html']) {
  for (const [tag] of fs.readFileSync(path.join(PUBLIC, file), 'utf8').matchAll(/<\w+[^>]*data-still="[^"]+"[^>]*>/g)) {
    const at = (name) => tag.match(new RegExp(`data-${name}="([^"]+)"`))[1];
    if (!scenes.has(at('still'))) scenes.set(at('still'), +at('from'));
  }
}
const asked = process.argv.slice(2), unknown = asked.filter((a) => !SHAPES[a] && !scenes.has(a) && a !== 'og');
if (unknown.length) { console.error(`no such shape or scene: ${unknown.join(', ')}\nscenes: ${[...scenes.keys()].join(', ')}`); process.exit(1); }
const pick = (names) => { const some = names.filter((n) => asked.includes(n)); return some.length ? some : names; };
const shapes = asked.length === 1 && asked[0] === 'og' ? [] : pick(Object.keys(SHAPES)), names = pick([...scenes.keys()]);

const server = await base(process.env.BASE);
const browser = await launch();
const shoot = (page, t, view, type, quality) => page.evaluate(([time, clock, more, mime, q]) => {
  window.__world.show(time, clock, more);
  return document.querySelector('.world-canvas').toDataURL(mime, q).split(',')[1];
}, [t, SECONDS, view, type, quality]);
const save = (file, data) => {
  const out = path.join(PUBLIC, 'stills', file);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, Buffer.from(data, 'base64'));
  console.log(`${file.padEnd(28)} ${String(Math.round(fs.statSync(out).size / 1024)).padStart(4)} KB`);
};

for (const shape of shapes) {
  const mine = names.filter((n) => !EXTRA.includes(shape) || scenes.get(n) < 0.4 || scenes.get(n) > 14.6);
  if (!mine.length) continue;
  const [w, h, scale] = SHAPES[shape], { page, context } = await openHeld(browser, server.url, { w, h, scale, bare: true });
  for (const name of mine) save(`${shape}/${name}.webp`, await shoot(page, scenes.get(name), {}, 'image/webp', 0.84));
  await context.close();
}
if (!asked.length || asked.includes('og')) {
  // nothing but the name, the stone and the sun; no words at the foot, so the shot may use the whole frame
  const { page, context } = await openHeld(browser, server.url, { w: 1200, h: 630, bare: true });
  save('og.jpg', await shoot(page, 0, { feet: [0.04, 0.04, 0.04] }, 'image/jpeg', 0.9));
  await context.close();
}
await browser.close();
await server.close();
