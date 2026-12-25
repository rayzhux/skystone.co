// The page is a day long. It opens on the sky as it is over Dubai now, and each piece further down is a later
// hour, chosen for its light, until the foot of the page comes back round to where the visitor began.
import { sunAt, paletteAt, phaseName, clock, dubaiHour, css } from './sky.js';

const mod = (x, n) => ((x % n) + n) % n;
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// Low in the sky the sun is given more of the screen than it has in fact, because that is where the colour is.
const spread = (u) => { const v = 2 * u - 1; return 0.5 + 0.5 * (0.45 * v + 0.55 * v * v * v); };
const gather = (x) => { let lo = -0.4, hi = 1.4; for (let i = 0; i < 26; i++) { const m = (lo + hi) / 2; if (spread(m) < x) lo = m; else hi = m; } return (lo + hi) / 2; };

/** The hours worth stopping at, best light first. */
function worthwhile(date) {
  const { sunrise, sunset, noon } = sunAt(12, date);
  return [sunset - 0.14, sunset + 0.34, sunrise + 0.42, sunset - 0.95, sunrise - 0.12, sunset + 0.68, mod(noon + 12, 24), sunrise - 0.62, sunrise + 2.1, noon];
}

export function createSky(date = new Date()) {
  const sky = { date, hour: 0, stage: { horizon: 0.4, aspect: 1.6, tall: false, head: null, name: 0 }, sun4: [0, 0, 0.06, 1], moon4: [0, 0, 0.05, 0], pal: null, info: null };
  const best = worthwhile(date);

  /**
   * An hour for every stop down the page. The first is `start`, the last is a day later, and `bright` says which of
   * those between are coloured stone and so deserve one of the good hours. The rest share the time between.
   */
  sky.schedule = (start, bright) => {
    const n = bright.length, need = bright.reduce((k, b, i) => k + (b && i > 0 && i < n - 1 ? 1 : 0), 0);
    const picks = best.map((h) => mod(h - start, 24)).filter((h) => h > 0.8 && h < 23.6).slice(0, need).sort((a, b) => a - b);
    const out = Array(n).fill(null);
    out[0] = start;
    out[n - 1] = start + 24;
    for (let i = 1, k = 0; i < n - 1; i++) if (bright[i]) out[i] = start + (picks[k++] ?? 24);
    for (let i = 1; i < n; i++) {
      if (out[i] !== null) continue;
      let j = i;
      while (out[j] === null) j++;
      out[i] = out[i - 1] + (out[j] - out[i - 1]) / (j - i + 1);
    }
    return out;
  };

  sky.set = (hour) => {
    const h = mod(hour, 24), s = sunAt(h, date), { horizon, aspect, tall, head } = sky.stage;
    sky.hour = h;
    sky.info = s;
    sky.pal = paletteAt(s);
    const day = smooth(-13, -3, s.alt), len = s.sunset - s.sunrise;
    const r = tall ? 0.044 : 0.058, lift = (1 - horizon) * (tall ? 0.4 : 0.48);
    const at = (u, size) => {
      const c = Math.min(1.25, Math.max(-0.25, u)), x = (spread(c) - 0.5) * aspect * (tall ? 0.74 : 0.8);
      const y = horizon + 0.012 + Math.sin(Math.PI * (c > 0 && !tall ? c ** 1.55 : c)) * lift;
      if (!head) return [x, y, size];
      // it never crosses the headline: it keeps below it, and climbs once it is clear of the last word
      const under = head[1] - r - 0.016, top = under + (1.2 - under) * smooth(head[0] + r + 0.012, head[0] + r + 0.28, x);
      return [x, -Math.log(Math.exp(-40 * y) + Math.exp(-40 * top)) / 40, size];
    };
    sky.sun4 = [...at((h - s.sunrise) / len, r), day];
    sky.moon4 = [...at(mod(h - s.sunset, 24) / (24 - len), r * 0.86), 1 - day];
    return sky;
  };

  /** The hour at which the body now in the sky would stand at x (slab units), for dragging it there. */
  sky.hourAtX = (x, isSun) => {
    const { aspect, tall } = sky.stage, { sunrise, sunset } = sky.info, len = sunset - sunrise;
    const u = Math.min(1.16, Math.max(-0.16, gather(x / (aspect * (tall ? 0.74 : 0.8)) + 0.5)));
    return isSun ? sunrise + u * len : sunset + u * (24 - len);
  };

  /** The hour's colours, for the page's own furniture. */
  sky.css = () => {
    const p = sky.pal, out = { '--rock': css(p.rock), '--metal': css(p.metal), '--sun': css(p.rim), '--paper': css(p.paper) };
    p.ramp.forEach((c, i) => { out[`--c${i}`] = css(c); });
    return out;
  };
  sky.clock = (h = sky.hour) => clock(h);
  sky.phase = (h) => phaseName(h === undefined ? sky.info : sunAt(mod(h, 24), date));
  return sky.set(dubaiHour(date));
}
export { dubaiHour };
