// The words and buttons around the visitor's stone: what it is called, saving a picture of it, and the link that
// carries it. The link holds the whole stone in twelve letters and digits, so nothing about a visit is stored.
import { encode, dateOf, WORDS } from './visit.js';
import { createTarget, deleteTarget } from './gl.js';

const $ = (s) => document.querySelector(s);
const HOW = [[1, 'untouched'], [6, 'barely stirred'], [14, 'gently stirred'], [23, 'stirred'], [31, 'well stirred'], [99, 'stirred right through']];
const COUNT = ['none', 'one', 'two', 'three', 'four', 'all five'];
const W = 1080, H = 1350;

export function bindKeepsake(art, signal) {
  const { ctx } = art, { gl, sky, visit } = ctx, opt = { signal };
  const box = $('[data-keep]'), title = $('[data-stone-title]'), nameAt = $('[data-stone-name]'), textAt = $('[data-stone-text]');
  const note = $('[data-keep-note]'), own = $('[data-own]'), sheet = $('[data-sheet]');
  if (!box) return { step() {}, show() {}, guest: null };
  let guest = visit.guest, now = null, code = '', name = '', clear = 0, tall = 0;

  const say = (t) => { note.textContent = t; clearTimeout(clear); clear = setTimeout(() => { note.textContent = ''; }, 5000); };
  const when = (s) => `${sky.clock(s.minute / 60)} on ${dateOf(s.day).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Dubai' })}`;
  const link = () => `${location.origin}${location.pathname}#stone-${code}`;

  /** Cut the stone again if anything about it has changed. */
  function refresh(zone) {
    const s = guest || visit.stone(art.hour()), c = encode(s);
    if (c === code || !zone.scene?.make) return;
    code = c; now = s;
    zone.scene.make(s);
    const found = WORDS.reduce((n, w, i) => n + ((s.found >> i) & 1), 0);
    name = `${sky.phase(s.minute / 60)}, ${HOW.find(([k]) => s.stir <= k)[1]}`;
    nameAt.textContent = name;
    const words = found ? `${COUNT[found]} of ${found === 5 ? 'its' : 'its five'} words brought out` : 'its five words still to be found';
    textAt.textContent = guest
      ? `Cut from the sky over Dubai at ${when(s)}, with ${words}.`
      : `Cut from the sky over Dubai at ${when(s)}, with ${words}. ${visit.moved ? 'The hour is the one you left the sun at.' : 'Drag the sun, stir the stone or find a word, and it changes.'}`;
    title.textContent = guest ? 'Someone’s visit, set in stone' : 'Your visit, set in stone';
    own.hidden = !guest;
    if (box.offsetHeight !== tall) { tall = box.offsetHeight; art.layout(); }  // a longer name moves the stone
  }

  /** A picture of the stone, 1080 by 1350, with its name under it. */
  async function picture(zone) {
    const { post, stone, noise } = ctx, to = createTarget(gl, W, H, 'byte'), px = new Uint8ClampedArray(W * H * 4);
    post.resize(W, H);
    gl.disable(gl.SCISSOR_TEST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, post.scene.fb);
    gl.viewport(0, 0, W, H);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    zone.scene.portrait({ ...stone.uniforms, uNoise: noise, uRes: [W, H], uAspect: W / H, uPx: 2, uSunAt: [0, 1], uPale: 0, uWordOn: 0, uQuiet: [0, 0, 0, 0] });
    post.finish(1, { to });
    gl.bindFramebuffer(gl.FRAMEBUFFER, to.fb);
    gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(px.buffer));
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    deleteTarget(gl, to);
    post.resize(gl.canvas.width, gl.canvas.height);
    ctx.ask();

    const raw = Object.assign(document.createElement('canvas'), { width: W, height: H }), c = Object.assign(document.createElement('canvas'), { width: W, height: H });
    raw.getContext('2d').putImageData(new ImageData(px, W, H), 0, 0);
    const g = c.getContext('2d');
    g.save(); g.scale(1, -1); g.drawImage(raw, 0, -H); g.restore();
    await Promise.all([document.fonts.load('72px Marcellus'), document.fonts.load('30px Geist')]).catch(() => {});
    g.fillStyle = '#fff';
    g.textAlign = 'center';
    g.font = '72px Marcellus, serif';
    while (g.measureText(name).width > W - 140) g.font = `${parseFloat(g.font) - 4}px Marcellus, serif`;
    g.fillText(name, W / 2, 1136);
    g.font = '31px Geist, sans-serif';
    g.fillText(`Dubai, ${when(now)}`, W / 2, 1194);
    g.font = '40px Marcellus, serif';
    g.fillText('skystone.co', W / 2, 1292);
    return new Promise((done, fail) => c.toBlob((b) => (b ? done(b) : fail(new Error('no picture'))), 'image/png'));
  }

  /** Hand the picture over: by the share sheet on a phone, as a file elsewhere. */
  async function hand(blob, file) {
    const f = new File([blob], file, { type: 'image/png' });
    if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [f] })) {
      try { await navigator.share({ files: [f], title: name, url: link() }); } catch (e) { if (e.name !== 'AbortError') throw e; }
      return '';
    }
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: file });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    return 'Saved.';
  }

  $('[data-save]').addEventListener('click', async () => {
    const zone = art.zones.find((z) => z.name === 'keep');
    let blob;
    try {
      blob = await picture(zone);
      say(await hand(blob, `skystone-${code}.png`));
    } catch {
      if (!blob) { say('That didn’t work here. Try copying the link instead.'); return; }
      const img = $('[data-sheet-img]');
      img.src = URL.createObjectURL(blob);
      img.alt = `${name}. A polished stone cut from the sky over Dubai at ${when(now)}`;
      sheet.showModal();
    }
  }, opt);
  $('[data-link]').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(link()); say('Link copied. Anyone who opens it sees this stone.'); } catch { say(link()); }
  }, opt);
  own.addEventListener('click', () => { guest = null; code = ''; try { history.replaceState(null, '', location.pathname); } catch { location.hash = ''; } scrollTo({ top: 0, behavior: ctx.still ? 'auto' : 'smooth' }); }, opt);

  let wait = 0;
  return {
    /** Called on every frame that the stone is on the screen. */
    step(dt, zone) { wait -= dt; if (wait <= 0) { wait = 0.4; refresh(zone); } },
    show() { box.hidden = false; },
    get guest() { return guest; },
  };
}
