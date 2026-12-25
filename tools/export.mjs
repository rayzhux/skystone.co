// Export the film to MP4, with the score: the ride a visitor gets from the play button, at an even pace.
//   exports/skystone-film-1920x1080.mp4
//   exports/skystone-film-1080x1920.mp4     the vertical cut; the film reframes itself for tall windows
//
// Usage: node tools/export.mjs [wide|tall] [--size=1280x720] [--fps=30] [--tier=high] [--part=1/3] [--keep]
// Needs: Playwright (see tools/lib.mjs) and ffmpeg on PATH. Without a GPU a frame takes about a second: run the parts
// (--part=1/3, 2/3, 3/3) side by side, each leaves its frames behind, and the last one started without --part joins them.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { ROOT, base, launch, openHeld } from './lib.mjs';

const flag = (name, or) => process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1] ?? or;
const FPS = +flag('fps', 30), part = flag('part'), tier = flag('tier', 'high'), size = flag('size')?.split('x').map(Number);
const CUTS = { wide: [1920, 1080], tall: [1080, 1920] };
const which = Object.keys(CUTS).filter((k) => process.argv.includes(k));
const OUT = path.join(ROOT, 'exports');

// film time against seconds: a rest at every scene, a move of a second and a half between two. A rest is never quite
// still: the film runs on through the moments that scene holds on the page (data-from, data-to)
const REST = 1, MOVE = 1.5, OPEN = 2.8, CLOSE = 2.8;
const html = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
const HELD = [...html.matchAll(/data-from="([\d.]+)" data-to="([\d.]+)" data-still="(\w[\w-]*)"/g)].filter((m) => m[3] !== 'services').map((m) => [+m[1], +m[2]]);
const KEYS = [];
let s = 0;
HELD.forEach(([from, to], i) => {
  KEYS.push([s, from], [s += i === 0 ? OPEN : i === HELD.length - 1 ? CLOSE : REST, to]);
  s += MOVE;
});
const SECONDS = KEYS.at(-1)[0];
function filmAt(sec) {
  let i = 0;
  while (i < KEYS.length - 2 && sec > KEYS[i + 1][0]) i++;
  const [a, x] = KEYS[i], [b, y] = KEYS[i + 1], k = Math.min(1, Math.max(0, (sec - a) / (b - a)));
  return x + (y - x) * (i % 2 ? k + 0.88 * (k * k * (3 - 2 * k) - k) : k); // it leaves a rest at the speed it had there
}

fs.mkdirSync(OUT, { recursive: true });
const server = await base(process.env.BASE);
const browser = await launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const frames = Math.round(SECONDS * FPS);

for (const name of which.length ? which : Object.keys(CUTS)) {
  const [w, h] = size || CUTS[name], dir = path.join(OUT, `frames-${name}-${w}x${h}`), file = (i) => path.join(dir, `f${String(i).padStart(5, '0')}.jpg`);
  fs.mkdirSync(dir, { recursive: true });
  const [k, n] = part ? part.split('/').map(Number) : [1, 1], from = Math.floor(((k - 1) * frames) / n), to = Math.floor((k * frames) / n);
  const todo = [];
  for (let i = from; i < to; i++) if (!fs.existsSync(file(i))) todo.push(i);
  const { page, context } = await openHeld(browser, server.url, { w, h, bare: true, tier });
  for (const i of todo) {
    const sec = i / FPS, t = filmAt(sec);
    const shot = await page.evaluate(([time, clock, rise, gate]) => {
      const { world, view, direct } = window.__world, scene = direct(time, clock, { ...view, rise, gate });
      scene.look.grain = 0.012;
      world.render(scene);
      return document.querySelector('.world-canvas').toDataURL('image/jpeg', 0.95).split(',')[1];
    }, [t, 6 + sec, Math.min(1, Math.max(0, (sec - 0.5) / 1.9)), Math.min(1, sec / 1.5) ** 2 * (3 - 2 * Math.min(1, sec / 1.5))]);
    fs.writeFileSync(`${file(i)}.part`, Buffer.from(shot, 'base64'));
    fs.renameSync(`${file(i)}.part`, file(i));
    if (i % 60 === 0) console.log(`${name}: frame ${i} of ${from}-${to}`);
  }
  if (!part) {
    // the score, rendered offline from the same film times
    const wav = path.join(dir, 'score.wav');
    fs.writeFileSync(wav, Buffer.from(await page.evaluate(renderScore, [Array.from({ length: frames }, (_, i) => filmAt(i / FPS)), FPS]), 'base64'));
    const out = path.join(OUT, `skystone-film-${w}x${h}.mp4`);
    execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-framerate', String(FPS), '-i', path.join(dir, 'f%05d.jpg'), '-i', wav,
      '-c:v', 'libx264', '-preset', 'slow', '-crf', '19', '-pix_fmt', 'yuv420p', '-profile:v', 'high', '-c:a', 'aac', '-b:a', '192k', '-shortest', '-movflags', '+faststart', out]);
    if (!process.argv.includes('--keep')) fs.rmSync(dir, { recursive: true, force: true });
    console.log(`wrote ${path.relative(ROOT, out)} (${SECONDS.toFixed(1)} s, ${(fs.statSync(out).size / 1e6).toFixed(1)} MB)`);
  }
  await context.close();
}
await browser.close();
await server.close();

/** runs in the page: plays the score against a list of film times and returns a 16-bit WAV file in base64 */
async function renderScore([times, fps]) {
  const { createScore } = await import('/world/score.js');
  const rate = 44100, seconds = times.length / fps, ac = new OfflineAudioContext(2, Math.ceil(seconds * rate), rate), score = createScore(ac);
  score.on();
  for (let i = 1; i < times.length; i++) {
    ac.suspend(i / fps).then(() => { score.follow(times[i], (times[i] - times[i - 1]) * fps, 0); ac.resume(); });
  }
  const sound = await ac.startRendering(), n = sound.length, bytes = new DataView(new ArrayBuffer(44 + n * 4));
  const text = (at, v) => [...v].forEach((c, i) => bytes.setUint8(at + i, c.charCodeAt(0)));
  text(0, 'RIFF'); bytes.setUint32(4, 36 + n * 4, true); text(8, 'WAVEfmt '); bytes.setUint32(16, 16, true);
  bytes.setUint16(20, 1, true); bytes.setUint16(22, 2, true); bytes.setUint32(24, rate, true); bytes.setUint32(28, rate * 4, true);
  bytes.setUint16(32, 4, true); bytes.setUint16(34, 16, true); text(36, 'data'); bytes.setUint32(40, n * 4, true);
  const [l, r] = [sound.getChannelData(0), sound.getChannelData(1)], fade = (i) => Math.min(1, i / (rate * 0.4), (n - i) / (rate * 1.6));
  for (let i = 0; i < n; i++) for (const [c, d] of [l, r].entries()) bytes.setInt16(44 + i * 4 + c * 2, Math.max(-1, Math.min(1, d[i] * fade(i))) * 32767, true);
  let out = '';
  const all = new Uint8Array(bytes.buffer);
  for (let i = 0; i < all.length; i += 32768) out += String.fromCharCode(...all.subarray(i, i + 32768));
  return btoa(out);
}
