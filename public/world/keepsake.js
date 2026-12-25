// Every visit cuts its own stone. The seed is the moment of arrival in Dubai, to the second, so the number under the
// stone is also its recipe: anyone who opens a link with that number sees the same one. Nothing is stored or sent.
const FORM = /^#stone-(\d{6})-(\d{6})$/;

const inDubai = (date) => Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Dubai', year: '2-digit', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
}).formatToParts(date).map((p) => [p.type, p.value]));

function describe(id, shared) {
  const [d, c] = id.split('-'), time = `${c.slice(0, 2)}:${c.slice(2, 4)}:${c.slice(4)}`;
  const day = new Date(Date.UTC(2000 + +d.slice(0, 2), +d.slice(2, 4) - 1, +d.slice(4)));
  const date = day.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  return {
    id, shared, seed: Number(id.replace('-', '')) % 4294967296, name: `№ ${id.replace('-', '‑')}`,
    line: shared ? `This stone was cut on ${date}, at ${time} in Dubai.` : `This stone was cut when you arrived, at ${time} in Dubai.`,
  };
}

export function stoneNow() {
  const p = inDubai(new Date());
  return describe(`${p.year}${p.month}${p.day}-${p.hour}${p.minute}${p.second}`, false);
}
export function stoneFrom(hash) {
  const m = FORM.exec(hash || '');
  return m ? describe(`${m[1]}-${m[2]}`, true) : null;
}
export const linkTo = (stone) => `${location.origin}${location.pathname}#stone-${stone.id}`;

/** the picture people take away: the stone across the sun, its number, and the name */
export async function card(picture, stone) {
  await document.fonts.load('600 40px Geist');
  const { width: w, height: h } = picture, g = picture.getContext('2d'), u = w / 1080, pad = 76 * u;
  const shade = g.createLinearGradient(0, h * 0.6, 0, h);
  shade.addColorStop(0, 'rgba(11,12,16,0)');
  shade.addColorStop(1, 'rgba(11,12,16,0.82)');
  g.fillStyle = shade;
  g.fillRect(0, h * 0.6, w, h * 0.4);
  g.textBaseline = 'alphabetic';
  g.fillStyle = '#F4F2EE';
  g.font = `600 ${108 * u}px Geist, sans-serif`;
  if ('letterSpacing' in g) g.letterSpacing = `${-4.6 * u}px`;
  const base = h - pad - 62 * u, word = g.measureText('Skystone').width;
  g.fillText('Skystone', pad - 5 * u, base);
  g.fillStyle = '#F2A65E';
  g.beginPath();
  g.arc(pad + word + 9 * u, base - 9 * u, 9.5 * u, 0, 7);
  g.fill();
  g.fillStyle = 'rgba(244,242,238,0.78)';
  g.font = `400 ${27 * u}px Geist, sans-serif`;
  if ('letterSpacing' in g) g.letterSpacing = '0px';
  g.fillText(`Stone ${stone.name}`, pad, h - pad);
  g.textAlign = 'right';
  g.fillText('skystone.co', w - pad, h - pad);
  g.textAlign = 'left';
  return new Promise((done) => picture.toBlob(done, 'image/jpeg', 0.93));
}

/** hand the picture over: the share sheet where there is one, otherwise a download */
export async function give(blob, stone) {
  const file = new File([blob], `skystone-${stone.id}.jpg`, { type: 'image/jpeg' });
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = file.name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 20000);
}
