// The sun over Dubai on 21 December, seen from a wall that faces due south, and the colour of its light.
// Directions: x to the right (east), y up, z out of the wall towards the reader (south).

const RAD = Math.PI / 180, LAT = 25.2 * RAD, DEC = -23.44 * RAD;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const mix = (a, b, k) => a + (b - a) * k;
const mix3 = (a, b, k) => [mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k)];

export const SUNRISE = 6.78, SUNSET = 17.22;          // solar hours
export const CLOCK = 0.28;                             // solar time to the clock on the wall in Dubai, in hours

export function sunAt(t) {
  const h = (t - 12) * 15 * RAD;
  const e = -Math.cos(DEC) * Math.sin(h);
  const n = Math.cos(LAT) * Math.sin(DEC) - Math.sin(LAT) * Math.cos(DEC) * Math.cos(h);
  const u = Math.sin(LAT) * Math.sin(DEC) + Math.cos(LAT) * Math.cos(DEC) * Math.cos(h);
  return [e, u, -n];
}

// Colour stops by the height of the sun, in degrees, before and after noon: mornings are clear, afternoons carry dust.
// sun, sky and gnd light the stone; low and high are the sky itself, as it should look on the page.
const AIR = [
  { a: -8, sun: [0, 0, 0],            sky: [.115, .150, .250], gnd: [.030, .032, .048], low: [[.30, .22, .27], [.34, .20, .22]], high: [[.050, .085, .21], [.050, .075, .20]] },
  { a: -2, sun: [0, 0, 0],            sky: [.235, .232, .300], gnd: [.060, .056, .068], low: [[.86, .47, .33], [.90, .34, .125]], high: [[.130, .190, .40], [.150, .140, .33]] },
  { a: 1,  sun: [.74, .325, .098],    sky: [.236, .234, .300], gnd: [.084, .066, .060], low: [[.90, .60, .42], [.93, .40, .135]], high: [[.140, .230, .48], [.175, .175, .39]] },
  { a: 6,  sun: [1.06, .610, .278],   sky: [.218, .258, .352], gnd: [.132, .104, .082], low: [[.74, .66, .56], [.92, .555, .265]], high: [[.130, .275, .56], [.170, .255, .48]] },
  { a: 13, sun: [1.12, .840, .575],   sky: [.200, .272, .395], gnd: [.190, .155, .122], low: [[.52, .64, .70], [.82, .68, .49]], high: [[.110, .280, .61], [.150, .305, .57]] },
  { a: 25, sun: [1.12, .930, .715],   sky: [.190, .275, .410], gnd: [.270, .228, .180], low: [[.42, .60, .75], [.62, .66, .64]], high: [[.088, .255, .61], [.115, .285, .60]] },
  { a: 42, sun: [1.10, .965, .790],   sky: [.182, .270, .405], gnd: [.330, .286, .230], low: [[.40, .58, .77], [.40, .58, .77]], high: [[.075, .235, .60], [.075, .235, .60]] },
];

export function lightAt(t) {
  const dir = sunAt(t), alt = Math.asin(clamp(dir[1], -1, 1)) / RAD;
  let i = 0; while (i < AIR.length - 2 && alt > AIR[i + 1].a) i++;
  const A = AIR[i], B = AIR[i + 1], k = clamp((alt - A.a) / (B.a - A.a)), pm = clamp((t - 11) / 3);
  const out = { t, dir, alt };
  for (const c of ['sun', 'sky', 'gnd']) out[c] = mix3(A[c], B[c], k);
  // the eye adapts: hold a sunlit wall near the same brightness all day, and let dawn be dim
  const wall = Math.max(0, dir[2]) * out.sun[1] + out.sky[1] * .576 + out.gnd[1] * .5;
  out.exposure = .98 / Math.pow(Math.max(wall, .16), .86) * (1 - .13 * pm * clamp((10 - alt) / 9));   // and let the evening be rich, not bright
  for (const c of ['low', 'high']) out[c] = mix3(mix3(A[c][0], A[c][1], pm), mix3(B[c][0], B[c][1], pm), k).map((v) => v * 1.12 / out.exposure);
  return out;
}

// The sky on the side away from the sun, as the terrace sees it: slate blue in the afternoon, then the rose of the last hour.
const AWAY = [{ t: 15.4, low: [.285, .335, .430], high: [.070, .135, .290] }, { t: 16.5, low: [.560, .400, .385], high: [.095, .140, .310] }];
export function awayAt(L) {
  const [a, b] = AWAY, k = clamp((L.t - a.t) / (b.t - a.t));
  return ['low', 'high'].map((c) => mix3(a[c], b[c], k).map((v) => v * 1.12 / L.exposure));
}

export function clockAt(t) {
  const m = Math.round((t + CLOCK) * 60), h = Math.floor(m / 60);
  return `${String(h).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}
