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
  return { alt, rising: mod(hour - noon + 12, 24) < 12, day, across, sunrise, sunset, noon };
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
// ramp: seven stones from the zenith down to the light. rock: a contrasting mineral. metal: the inlay.
// core, mid, rim: the rings of the sun (by night, the moon).
// paper is the pale stone the page's words are read on: always near white, with a trace of the hour in it.
const WHITE = lab('#f7f5f0');
const P = (ramp, rock, metal, core, mid, rim) => {
  const r = ramp.map(lab);
  return { ramp: r, rock: lab(rock), metal: lab(metal), core: lab(core), mid: lab(mid), rim: lab(rim), paper: mix(WHITE, [Math.max(r[6][0], 0.95), r[6][1], r[6][2]], 0.4) };
};
const MIDNIGHT = P(['#03040a', '#090c22', '#151a45', '#2a3272', '#5563a5', '#a9b6da', '#eff1fa'], '#23857f', '#e9dfca', '#ffffff', '#e6e9f6', '#97a4d2');
const NIGHT = P(['#04060f', '#08122b', '#0d2348', '#163f69', '#3a6b8e', '#90b1c6', '#e8eef3'], '#5d4a90', '#e6d7b8', '#ffffff', '#dce6f0', '#8fa9c8');
const FIRST = P(['#070a1f', '#121a45', '#2a2f6e', '#584d95', '#9b76b0', '#e4a8b0', '#fde4cf'], '#2b7f90', '#f0d2a8', '#ffffff', '#efe3ea', '#b79cc8');
const DAWN = P(['#0d1336', '#26306d', '#584b95', '#a469a2', '#ea8c9b', '#ffbd9a', '#fff0d8'], '#2f93a3', '#f6cd90', '#fffaf0', '#ffc6a0', '#f0808c');
const SUNRISE = P(['#122049', '#2b4c88', '#6574b0', '#c086a8', '#f69884', '#ffca8b', '#fff6e0'], '#1b8c9f', '#f5c376', '#fffdf4', '#ffcf86', '#f5805e');
const MORNING = P(['#0a2450', '#13508b', '#2a86b8', '#69b9cb', '#f4b88b', '#ffdfab', '#fffbef'], '#e2755a', '#ecb561', '#fffef8', '#ffd98a', '#f29a5b');
const FORENOON = P(['#071f4e', '#0c469a', '#1b76cc', '#45a5dd', '#94d3e8', '#fbe2bd', '#fffcf2'], '#ee7f5c', '#ebb050', '#ffffff', '#ffdf8c', '#f59f52');
const NOON = P(['#06214a', '#094585', '#0a74b2', '#14a2b9', '#5bcec6', '#c2ecdf', '#fffdf4'], '#ef855a', '#e9ae4a', '#ffffff', '#ffe08a', '#f4a24e');
const AFTERNOON = P(['#0a2350', '#11528d', '#2488b0', '#5eb7b4', '#b5d8b6', '#ffe5ae', '#fffbea'], '#dd6a48', '#f0b552', '#fffef6', '#ffdb7d', '#f29447');
const GOLDEN = P(['#0b2045', '#1b4975', '#487e93', '#b8a07c', '#f0a150', '#ffce7a', '#fff3cf'], '#c4432e', '#f8c25e', '#fffbea', '#ffcf6b', '#ee7f38');
const SUNSET = P(['#140e36', '#3c1b5d', '#872864', '#d84150', '#fb7a39', '#ffbb50', '#fff0c2'], '#1a6c86', '#ffcd6e', '#fff6da', '#ffb84a', '#ec4a35');
const DUSK = P(['#0b0b2a', '#211a57', '#582a7e', '#a63d84', '#ea6974', '#feac80', '#ffe8c4'], '#127a8d', '#fbcf88', '#fff0de', '#ff9f78', '#c8427c');
const BLUE = P(['#060920', '#0f1b4c', '#1d3588', '#484eb0', '#8b72c6', '#daa2c5', '#fce1d9'], '#c55a73', '#efcfae', '#ffffff', '#ead9ee', '#a08ad0');

const RISE = [[-48, MIDNIGHT], [-15, NIGHT], [-8, FIRST], [-2.5, DAWN], [3, SUNRISE], [11, MORNING], [22, FORENOON], [36, NOON]];
const SET = [[-48, MIDNIGHT], [-15, NIGHT], [-8.5, BLUE], [-3.5, DUSK], [2, SUNSET], [11, GOLDEN], [22, AFTERNOON], [36, NOON]];

function blend(a, b, t) {
  return {
    ramp: a.ramp.map((c, i) => mix(c, b.ramp[i], t)), rock: mix(a.rock, b.rock, t), metal: mix(a.metal, b.metal, t),
    core: mix(a.core, b.core, t), mid: mix(a.mid, b.mid, t), rim: mix(a.rim, b.rim, t), paper: mix(a.paper, b.paper, t),
  };
}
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
