// The sky over Dubai, now. The hero's colours follow the real height of the sun there, so the page looks different at
// dawn, noon, dusk and night. Everything is worked out from the clock; nothing is fetched.
import { rgb, blend } from './math.js';

const LAT = 25.2, LON = 55.27, RAD = Math.PI / 180;

/** Height of the sun over Dubai in degrees, and whether it is climbing. Good to about half a degree. */
export function sun(date = new Date()) {
  const d = date.getTime() / 864e5 + 2440587.5 - 2451545; // days since J2000
  const g = (357.529 + 0.98560028 * d) * RAD;
  const l = (280.459 + 0.98564736 * d + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD;
  const e = (23.439 - 0.00000036 * d) * RAD;
  const ra = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l)), dec = Math.asin(Math.sin(e) * Math.sin(l));
  const hour = ((18.697374558 + 24.06570982441908 * d) % 24) * 15 * RAD + LON * RAD - ra;
  const up = Math.asin(Math.sin(LAT * RAD) * Math.sin(dec) + Math.cos(LAT * RAD) * Math.cos(dec) * Math.cos(hour));
  return { height: up / RAD, rising: Math.sin(hour) < 0 };
}

// height of the sun: colour overhead, half way down and at the horizon, and the ink for Stone
const SKY = [
  [-14, '#0b1230', '#16245a', '#3356b4', '#05070f'],
  [-7, '#16205a', '#4a4a9c', '#d77f7a', '#0a0912'],
  [-1, '#4c64b8', '#c9849f', '#ff9a5c', '#0e0e10'],
  [5, '#7db4ee', '#f0c3a6', '#ffb877', '#0e0e10'],
  [13, '#8fcaff', '#c2e2ff', '#ffe6c9', '#0e0e10'],
  [24, '#8ecbff', '#a9d6ff', '#cfe9ff', '#0e0e10'],
  [90, '#86c7ff', '#a9d6ff', '#c8e6ff', '#0e0e10'],
].map(([h, ...c]) => [h, c.map((x) => rgb(x))]);
const DAY = rgb('#0e0e10'), NIGHT = rgb('#f3f1ff');

export function palette(height) {
  let i = 0;
  while (i < SKY.length - 2 && height > SKY[i + 1][0]) i++;
  const [a, ca] = SKY[i], [b, cb] = SKY[i + 1];
  const k = Math.min(1, Math.max(0, (height - a) / (b - a)));
  const [top, mid, low, stone] = ca.map((c, j) => blend(c, cb[j], k));
  // the copy is dark on the day's sky and light on the night's, with nothing in between, so that it can always be read
  return { top, mid, low, ink: height < 0.3 ? NIGHT : DAY, stone, stars: Math.min(1, Math.max(0, (-6 - height) / 6)) };
}

/** The sun over Dubai at this moment. `?sun=12` in the address looks at another height, for checking the colours. */
export function here() {
  const h = new URLSearchParams(location.search).get('sun');
  return h === null || h === '' || !Number.isFinite(+h) ? sun() : { height: +h, rising: true };
}

export const clock = (date = new Date()) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Dubai', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(date);

/** One plain sentence about it. */
export function describe({ height, rising }, time) {
  const h = Math.round(height);
  const where = h === 0 ? 'the sun on the horizon' : h > 0 ? `the sun ${h}° above the horizon` : height > -6 ? `the sun just ${rising ? 'below the horizon, on its way up' : 'below the horizon'}` : 'after dark';
  return `The sky on this page is the sky over Dubai: ${time}, ${where}.`;
}
