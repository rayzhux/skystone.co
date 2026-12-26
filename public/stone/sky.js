// The sky over Dubai, as numbers: where the sun is, and what colour the stone should be because of it.
// Everything here is a pure function of a date and an hour, so any moment of any day can be asked for.

const LAT = 25.2048, LON = 55.2708, TZ = 4;
const RAD = Math.PI / 180;
const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const mod = (x, n) => ((x % n) + n) % n;

// ---------------------------------------------------------------- the sun

/** Declination (degrees) and the hour of solar noon in Dubai time, for a date. */
function solarDay(date) {
  const n = date.getTime() / 86400000 - 10957.5; // days since J2000
  const L = mod(280.46 + 0.9856474 * n, 360);
  const g = mod(357.528 + 0.9856003 * n, 360) * RAD;
  const lam = (L + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD;
  const eps = (23.439 - 0.0000004 * n) * RAD;
  const dec = Math.asin(Math.sin(eps) * Math.sin(lam)) / RAD;
  const ra = Math.atan2(Math.cos(eps) * Math.sin(lam), Math.cos(lam)) / RAD;
  const eot = (mod(L - ra + 180, 360) - 180) * 4; // minutes
  return { dec, noon: 12 + TZ - LON / 15 - eot / 60 };
}

/** The Dubai clock as a decimal hour, 0 to 24. */
export function dubaiHour(date = new Date()) {
  return mod(date.getTime() / 3600000 + TZ, 24);
}

/** Sun (or moon) for a decimal Dubai hour on a date. */
export function sunAt(hour, date = new Date()) {
  const { dec, noon } = solarDay(date);
  const altAt = (h) => {
    const H = (h - noon) * 15 * RAD;
    return Math.asin(Math.sin(LAT * RAD) * Math.sin(dec * RAD) + Math.cos(LAT * RAD) * Math.cos(dec * RAD) * Math.cos(H)) / RAD;
  };
  const cosH0 = (Math.sin(-0.833 * RAD) - Math.sin(LAT * RAD) * Math.sin(dec * RAD)) / (Math.cos(LAT * RAD) * Math.cos(dec * RAD));
  const half = Math.acos(clamp(cosH0, -1, 1)) / RAD / 15;
  const sunrise = noon - half, sunset = noon + half;
  const alt = altAt(hour);
  const day = hour >= sunrise && hour < sunset;
  // how far across the sky the sun (or, by night, the moon) has travelled, 0 to 1
  const across = day ? (hour - sunrise) / (sunset - sunrise) : mod(hour - sunset, 24) / (24 - (sunset - sunrise));
  // its bearing, clockwise from north
  const H = (hour - noon) * 15 * RAD, D = dec * RAD, F = LAT * RAD;
  const azimuth = 180 + Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(F) - Math.tan(D) * Math.cos(F)) / RAD;
  return { alt, azimuth, rising: mod(hour - noon + 12, 24) < 12, day, across, sunrise, sunset, noon };
}

// ---------------------------------------------------------------- colour (OKLab, so blends between hours stay clean)
const hex = (h) => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => c / 255); };
const toLin = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
const toSrgb = (c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);
function linToLab([r, g, b]) {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
function labToLin([L, a, b]) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
}
const lab = (h) => linToLab(hex(h).map(toLin));
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
export const css = (labv) => {
  const [r, g, b] = labToLin(labv).map((c) => Math.round(clamp(toSrgb(clamp(c))) * 255));
  return `rgb(${r}, ${g}, ${b})`;
};
export const lin = (labv) => labToLin(labv).map((c) => Math.max(0, c));

// ---------------------------------------------------------------- the hours
// ramp: seven stones, from the dark outside of the agate to its light heart. rock: a contrasting mineral. metal: the
// inlay. core, mid, rim: the light itself. They are the colours of real agate, onyx and jasper, not of the sky; the
// hour only chooses which.
const P = (ramp, rock, metal, core, mid, rim) => ({ ramp: ramp.map(lab), rock: lab(rock), metal: lab(metal), core: lab(core), mid: lab(mid), rim: lab(rim) });
const MIDNIGHT = P(['#060a1c', '#0e1c40', '#183566', '#2f5f86', '#8a8572', '#e3ae66', '#ffedc4'], '#1f6a70', '#dcb978', '#fff5dc', '#ffcf85', '#e39a45');
const NIGHT = P(['#080c20', '#122349', '#1f416f', '#3f6f8e', '#998d78', '#ebb56e', '#fff1cf'], '#7d3350', '#dcb978', '#fff5dc', '#ffcf85', '#e39a45');
const FIRST = P(['#0a0d20', '#1a2142', '#363a66', '#6a5a86', '#a98295', '#e0b4a0', '#fdeacf'], '#2a6472', '#dcb67c', '#fff8ea', '#f6cfae', '#d08f86');
const DAWN = P(['#101430', '#2a2f58', '#55507e', '#94708e', '#cf9490', '#f0c19c', '#fff1da'], '#2a6d7c', '#deb473', '#fffaf0', '#ffd0a4', '#e08f7c');
const SUNRISE = P(['#0f1c38', '#23446a', '#4f6f8f', '#9a8b98', '#d9a28c', '#f5cd9c', '#fff5e2'], '#a4523d', '#dcaf66', '#fffdf4', '#ffd79a', '#ea9160');
const MORNING = P(['#08192c', '#12395a', '#2c6480', '#6b99a2', '#c3beA5', '#efd6ac', '#fffaee'], '#a9573a', '#d6a75c', '#fffef8', '#ffe0a4', '#eda060');
const FORENOON = P(['#061a30', '#0d3a60', '#1f6786', '#5f9fa8', '#b9cdbd', '#eedfbd', '#fffcf4'], '#b0603a', '#d3a558', '#ffffff', '#ffe6b0', '#f0a75c');
const NOON = P(['#051b2e', '#0a3b58', '#146a80', '#4fa3a2', '#adcfc0', '#ecE2c4', '#fffdf6'], '#b5683c', '#d1a356', '#ffffff', '#ffe9b8', '#f2ad5e');
const AFTERNOON = P(['#081c2c', '#123f54', '#2b6c74', '#7ba18c', '#cfc59a', '#f3dba4', '#fffaea'], '#a94c30', '#d8a653', '#fffef6', '#ffe09a', '#ee9c4c');
const GOLDEN = P(['#0f1a28', '#1f3b48', '#4f5f56', '#a07c4c', '#dda356', '#f6cf88', '#fff4d6'], '#8c2f28', '#e0ad58', '#fffbea', '#ffd27c', '#e98a3a');
const SUNSET = P(['#170d25', '#3c1636', '#7c243c', '#bd4a34', '#e58440', '#f8bd6c', '#fff0ca'], '#1d5668', '#e8b766', '#fff6da', '#ffc468', '#ec6f36');
const DUSK = P(['#10102a', '#2a1f4c', '#5a305e', '#95485f', '#cf7a66', '#efb388', '#ffe9ca'], '#1c6072', '#e3b679', '#fff0de', '#ffb286', '#cf5f6a');
const BLUE = P(['#0b0f26', '#19244c', '#323c74', '#625d90', '#a07d92', '#e6b18d', '#ffeacb'], '#8c3a52', '#dfba82', '#fff8ec', '#facfa0', '#d0918c');

function blend(a, b, t) {
  return {
    ramp: a.ramp.map((c, i) => mix(c, b.ramp[i], t)), rock: mix(a.rock, b.rock, t), metal: mix(a.metal, b.metal, t),
    core: mix(a.core, b.core, t), mid: mix(a.mid, b.mid, t), rim: mix(a.rim, b.rim, t),
  };
}
// Red jasper does not turn into blue without going grey on the way, so where the mineral changes it goes through a third.
const by = (a, b, rock) => ({ ...blend(a, b, 0.5), rock: lab(rock) });
const RISE = [[-48, MIDNIGHT], [-15, NIGHT], [-8, FIRST], [-2.5, DAWN], [0.4, by(DAWN, SUNRISE, '#7d4676')], [3, SUNRISE], [11, MORNING], [22, FORENOON], [36, NOON]];
const SET = [[-48, MIDNIGHT], [-15, NIGHT], [-8.5, BLUE], [-6, by(BLUE, DUSK, '#514084')], [-3.5, DUSK], [2, SUNSET], [6, by(SUNSET, GOLDEN, '#742649')], [11, GOLDEN], [22, AFTERNOON], [36, NOON]];

export function paletteAt({ alt, rising }) {
  const K = rising ? RISE : SET;
  if (alt <= K[0][0]) return K[0][1];
  for (let i = 1; i < K.length; i++) {
    if (alt <= K[i][0]) {
      const t = (alt - K[i - 1][0]) / (K[i][0] - K[i - 1][0]);
      return blend(K[i - 1][1], K[i][1], t * t * (3 - 2 * t));
    }
  }
  return K[K.length - 1][1];
}

/** The ramp as `n` linear-light RGBA texels, zenith first. */
export function rampTexels(pal, n = 128) {
  const out = new Float32Array(n * 4);
  const last = pal.ramp.length - 1;
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * last;
    const k = Math.min(last - 1, Math.floor(x));
    const c = lin(mix(pal.ramp[k], pal.ramp[k + 1], x - k));
    out.set([c[0], c[1], c[2], 1], i * 4);
  }
  return out;
}

/** What people call this hour. */
export function phaseName({ alt, rising, day }) {
  if (alt < -14) return 'Night';
  if (rising) {
    if (alt < -5) return 'First light';
    if (alt < -0.8) return 'Dawn';
    if (alt < 7) return 'Sunrise';
    return alt < 30 ? 'Morning' : 'Late morning';
  }
  if (alt > 26) return 'Early afternoon';
  if (alt > 13) return 'Afternoon';
  if (alt > 4.5) return 'Golden hour';
  if (alt > -0.8) return 'Sunset';
  if (alt > -6) return 'Dusk';
  return 'Blue hour';
}

export const clock = (hour) => {
  const m = Math.floor(mod(hour, 24) * 60 + 1e-6);
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};
