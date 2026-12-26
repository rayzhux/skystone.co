// The sky over Dubai: how far it has turned, where the sun is, and the stars themselves.

const RAD = Math.PI / 180;
export const DUBAI = { lat: 25.2048 * RAD, lon: 55.2708 * RAD };

const days = (date) => date.getTime() / 86400000 + 2440587.5 - 2451545;   // since noon, 1 January 2000

/** Local sidereal time in radians: the right ascension now due south. */
export function sidereal(date = new Date()) {
  const d = days(date);
  return ((280.46061837 + 360.98564736629 * d) % 360) * RAD + DUBAI.lon;
}

/** The sun's height above Dubai's horizon, in degrees (good to a small fraction of a degree). */
export function sunHeight(date = new Date()) {
  const d = days(date), g = (357.529 + 0.98560028 * d) * RAD;
  const l = (280.459 + 0.98564736 * d + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD, e = 23.439 * RAD;
  const ra = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l)), dec = Math.asin(Math.sin(e) * Math.sin(l));
  const h = sidereal(date) - ra;
  return Math.asin(Math.sin(DUBAI.lat) * Math.sin(dec) + Math.cos(DUBAI.lat) * Math.cos(dec) * Math.cos(h)) / RAD;
}

/** Reads the catalogue made by tools/stars.mjs: stars, brightest first, and the lines of the constellations. */
export async function readStars(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  const buffer = await new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(), v = new DataView(buffer);
  const n = v.getUint16(0, true), lines = v.getUint16(2, true), ra = (o) => v.getUint16(o, true) / 65535 * 2 * Math.PI, dec = (o) => v.getInt16(o, true) / 32767 * Math.PI / 2;
  const stars = new Float32Array(n * 4);
  let o = 6;
  for (let i = 0; i < n; i++, o += 6) stars.set([ra(o), dec(o + 2), v.getUint8(o + 4) / 30 - 2, v.getUint8(o + 5) / 255], i * 4);
  const counts = []; for (let i = 0; i < lines; i++) counts.push(v.getUint8(o++));
  const joins = [];
  for (const c of counts) for (let i = 0; i < c; i++, o += 4) if (i < c - 1) joins.push(ra(o), dec(o + 2), ra(o + 4), dec(o + 6), (i + Math.random()) / c);
  return { stars, joins: new Float32Array(joins) };
}
