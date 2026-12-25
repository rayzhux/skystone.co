// What a visitor does here is what their stone is made of: where they left the sun, how far they stirred, which
// words they brought out. It is kept in the page only, never stored or sent; a link carries it if they choose to
// copy one.
const DAY0 = Date.UTC(2024, 0, 1), DAY = 86400000, TZ = 4 * 3600000;
export const WORDS = ['hold', 'comb', 'conduct', 'set', 'look'];

/** A stone as twelve letters and digits: seed (5), day (3), minute and words found (3), stirring (1). */
export function encode({ seed, day, minute, found, stir }) {
  const b = (n, w) => Math.max(0, Math.round(n)).toString(36).padStart(w, '0').slice(-w);
  return b(seed, 5) + b(day, 3) + b(minute * 32 + found, 3) + b(Math.min(35, stir), 1);
}
export function decode(code) {
  if (!/^[0-9a-z]{12}$/.test(code)) return null;
  const n = (a, b) => parseInt(code.slice(a, b), 36), m = n(8, 11);
  const s = { seed: n(0, 5), day: n(5, 8), minute: Math.floor(m / 32), found: m % 32, stir: n(11, 12) };
  return s.minute < 1440 && s.seed < 2 ** 24 ? s : null;
}
export const dateOf = (day) => new Date(DAY0 + day * DAY - TZ + DAY / 2);

export function createVisit(query) {
  const given = parseInt(query.get('seed'), 10);
  const seed = given >= 0 ? given % 2 ** 24 : crypto.getRandomValues(new Uint32Array(1))[0] >>> 8;
  const guest = decode((location.hash.match(/^#stone-([0-9a-z]{12})$/) || [])[1] || '');
  let far = 0, seconds = 0;
  return {
    seed, guest, moved: false, found: new Set(),
    stir(d) { far += d; },
    live(dt) { seconds += dt; },
    get stirred() { return far; },
    get seconds() { return seconds; },
    /** The stone as it stands at an hour of today. */
    stone(hour) {
      return {
        seed,
        day: Math.floor((Date.now() + TZ - DAY0) / DAY),
        minute: Math.floor((((hour % 24) + 24) % 24) * 60) % 1440,
        found: WORDS.reduce((n, w, i) => n | (this.found.has(w) ? 1 << i : 0), 0),
        stir: Math.round(35 * (1 - Math.exp(-far / 22))),
      };
    },
  };
}
