// The sound of it, off until it is asked for. Stones have been played as chimes for a very long time, so everything
// here is struck, rubbed or set down: a bar of stone rings at 1, 2.76 and 5.4 times its pitch, and stops quickly.
// All of it is made in the browser; there are no recordings.
const NOTES = [0, 2, 4, 7, 9];                                   // five notes that cannot disagree
const pitch = (n) => 146.83 * 2 ** (Math.floor(n / 5) + NOTES[((n % 5) + 5) % 5] / 12);

/** `ac`: an audio context, made by the caller inside the click that asked for sound (browsers insist on it). */
export function createSound(ac) {
  const t0 = () => ac.currentTime;
  const gain = (v, to) => { const g = ac.createGain(); g.gain.value = v; if (to) g.connect(to); return g; };
  const limit = ac.createDynamicsCompressor();
  limit.threshold.value = -14; limit.ratio.value = 5;
  limit.connect(ac.destination);
  const out = gain(0, limit), dry = gain(0.8, out), room = ac.createConvolver(), wet = gain(0.5, out);
  room.connect(wet);

  // a stone hall, about two and a half seconds long
  const len = Math.floor(ac.sampleRate * 2.6), hall = ac.createBuffer(2, len, ac.sampleRate);
  for (let c = 0; c < 2; c++) { const d = hall.getChannelData(c); let low = 0; for (let i = 0; i < len; i++) { const k = i / len; low += ((Math.random() * 2 - 1) - low) * (0.75 - 0.6 * k); d[i] = low * (1 - k) ** 3.2; } }
  room.buffer = hall;
  const hiss = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
  hiss.getChannelData(0).forEach((_, i, a) => { a[i] = Math.random() * 2 - 1; });

  const at = (pan, send = 0.6) => { const p = ac.createStereoPanner(); p.pan.value = Math.max(-0.9, Math.min(0.9, pan * 1.6)); p.connect(dry); p.connect(gain(send, room)); return p; };
  const noise = (filter, freq, q, to) => {
    const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = gain(0, to);
    s.buffer = hiss; s.loop = true; f.type = filter; f.frequency.value = freq; f.Q.value = q;
    s.connect(f); f.connect(g); s.start(0, Math.random() * 2);
    return { f, g };
  };

  // the hour: a low fifth that opens as the sun climbs
  const bed = gain(0, out), tone = ac.createBiquadFilter();
  tone.type = 'lowpass'; tone.frequency.value = 300; tone.connect(bed); bed.connect(gain(0.6, room));
  for (const [f, v, kind] of [[73.42, 0.5, 'sine'], [73.6, 0.22, 'triangle'], [110, 0.26, 'triangle'], [146.9, 0.12, 'sine'], [220.4, 0.05, 'triangle']]) {
    const o = ac.createOscillator(), g = gain(v, tone), l = ac.createOscillator(), d = gain(v * 0.4, g.gain);
    o.type = kind; o.frequency.value = f; o.connect(g); o.start();
    l.frequency.value = 0.05 + Math.random() * 0.09; l.connect(d); l.start();
  }
  const rubbed = noise('bandpass', 700, 1.4, at(0, 0.35)), grains = noise('highpass', 3600, 0.4, at(0, 0.2));
  const grow = ac.createOscillator(), grown = gain(0, at(0, 0.8));
  grow.type = 'triangle'; grow.frequency.value = 73; grow.connect(grown); grow.start();
  let last = 0, rub = 0, wanted = false;

  const s = {
    on(yes) {
      wanted = yes;
      if (yes) ac.resume();
      out.gain.cancelScheduledValues(t0());
      out.gain.setTargetAtTime(yes ? 0.85 : 0, t0(), yes ? 0.5 : 0.12);
      bed.gain.setTargetAtTime(yes ? 0.12 : 0, t0(), 1.2);
      if (!yes) setTimeout(() => { if (!wanted) ac.suspend(); }, 900);
    },
    hush(yes) { if (yes) ac.suspend(); else ac.resume(); },
    /** Struck stone: note number, where from (-1 to 1), how hard. */
    chime(n, pan = 0, hard = 0.5) {
      const t = t0(), f = pitch(n), to = at(pan, 0.9);
      for (const [r, v, d] of [[1, 1, 1.5], [2.756, 0.42, 0.55], [5.404, 0.16, 0.2]]) {
        const o = ac.createOscillator(), g = gain(0, to);
        o.frequency.value = f * r * (1 + (Math.random() - 0.5) * 0.002);
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(0.16 * v * hard, t + 0.004);
        g.gain.exponentialRampToValueAtTime(0.0001, t + d);
        o.connect(g); o.start(t); o.stop(t + d + 0.05);
      }
    },
    /** A stone put down in its bed. */
    clack(pan = 0, size = 6) {
      const t = t0(), to = at(pan, 0.5), o = ac.createOscillator(), g = gain(0, to), b = ac.createBufferSource(), f = ac.createBiquadFilter(), k = gain(0, to);
      o.frequency.setValueAtTime(210 - size * 9, t); o.frequency.exponentialRampToValueAtTime(82, t + 0.09);
      g.gain.setValueAtTime(0.5, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
      o.connect(g); o.start(t); o.stop(t + 0.25);
      b.buffer = hiss; f.type = 'bandpass'; f.frequency.value = 1900 + Math.random() * 900; f.Q.value = 1.8;
      k.gain.setValueAtTime(0.5, t); k.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
      b.connect(f); f.connect(k); b.start(t, Math.random()); b.stop(t + 0.08);
      s.chime(4 + Math.floor(Math.random() * 6), pan, 0.4);
    },
    /** Every word brought out ends the same way. */
    found() { [0, 2, 4, 5, 7, 9].forEach((n, i) => setTimeout(() => s.chime(n + 5, (i - 2.5) / 4, 0.8), i * 95)); },
    /** Called every frame: how fast hands are moving over stone, over grains, how large an agate is growing, and the sun's height. */
    frame(dt, { speed = 0, pan = 0, y = 0.5, grain = 0, size = 0, alt = 0 }) {
      const t = t0(), set = (p, v, c = 0.06) => p.setTargetAtTime(v, t, c);
      set(rubbed.g.gain, Math.min(0.10, speed * 0.05)); set(rubbed.f.frequency, 420 + Math.min(3, speed) * 420);
      set(grains.g.gain, grain * 0.055, 0.02);
      set(grown.gain, size > 0 ? 0.05 + Math.min(0.12, size * 0.2) : 0, size > 0 ? 0.1 : 0.25); set(grow.frequency, 73.42 * (1 + Math.min(3, size * 2.6)), 0.08);
      set(tone.frequency, 260 + Math.max(0, alt + 12) * 26, 0.6);
      rub += speed * dt; last += dt;
      if (rub > 0.17 && last > 0.075) { rub = 0; last = 0; s.chime(Math.round(y * 13) + (Math.random() < 0.3 ? 1 : 0), pan, 0.22 + Math.min(0.4, speed * 0.12)); }
    },
    end() { ac.close(); },
  };
  return s;
}
