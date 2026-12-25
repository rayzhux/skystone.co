// The score, synthesised live and led by the film instead of a clock: the chord follows the scene, the brightness
// follows the sun, and the crystals ring when they move. D minor before dawn, D major in daylight. Loaded only when
// someone turns the sound on.
const STEP = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const hz = (n) => { const m = /^([A-G])([#b]?)(\d)$/.exec(n); return 440 * 2 ** ((STEP[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + 12 * (+m[3] + 1) - 69) / 12); };

//   from film time, bass, pad, what the crystals ring
const CHORDS = [
  [0.0, 'D2', ['D3', 'A3', 'E4'], ['D6', 'A5', 'E6']],
  [1.0, 'D2', ['D3', 'F3', 'A3', 'E4'], ['D6', 'F6', 'A5', 'E6', 'C6']],
  [2.3, 'Bb1', ['Bb2', 'D3', 'F3', 'A3', 'C4'], ['D6', 'F6', 'A6', 'C6', 'Bb5']],
  [3.6, 'G1', ['G2', 'Bb2', 'D3', 'F3', 'A3'], ['D6', 'F6', 'A5', 'Bb5', 'G6']],
  [4.6, 'F1', ['F2', 'C3', 'E3', 'G3', 'A3'], ['C6', 'E6', 'G5', 'A5', 'F6']],
  [5.6, 'A1', ['A2', 'D3', 'E3', 'G3', 'C4'], ['D6', 'E6', 'G6', 'A5', 'C6']],
  [6.7, 'D2', ['D3', 'F3', 'A3', 'C4', 'E4'], ['D6', 'F6', 'A6', 'E6', 'C6']],
  [8.2, 'Bb1', ['Bb2', 'F3', 'A3', 'D4'], ['D6', 'F6', 'A5']],
  [9.5, 'G1', ['G2', 'D3', 'F3', 'Bb3'], ['D6', 'G5', 'Bb5']],
  [10.4, 'A1', ['A2', 'D3', 'E3', 'G3'], ['D6', 'E6', 'A5']],
  [11.4, 'D2', ['D3', 'F#3', 'A3', 'C#4', 'E4'], ['D6', 'F#6', 'A6', 'E6', 'C#6']],
];

/** offline: a context to render into, for exporting the film */
export function createScore(offline) {
  const ac = offline || new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });
  const node = (type, set = {}, ...to) => {
    const n = ac[`create${type}`]();
    for (const [k, v] of Object.entries(set)) if (n[k] instanceof AudioParam) n[k].value = v; else n[k] = v;
    to.reduce((a, b) => (a.connect(b), b), n);
    return n;
  };

  // ---- the room
  const out = node('DynamicsCompressor', { threshold: -18, knee: 12, ratio: 3, attack: 0.008, release: 0.25 }, ac.destination);
  const master = node('Gain', { gain: 0 }, out);
  const noise = (seconds, shape) => {
    const b = ac.createBuffer(2, Math.floor(ac.sampleRate * seconds), ac.sampleRate);
    for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * shape(i / d.length); }
    return b;
  };
  const verb = node('Convolver', { buffer: noise(4.2, (x) => (1 - x) ** 3.4) }, master);
  const wet = node('Gain', { gain: 0.6 }, node('BiquadFilter', { type: 'lowpass', frequency: 4600 }, verb));
  const hiss = noise(2.4, () => 1);

  // ---- what sounds all the time: a pad that changes chord, a bass under it, and the wind
  const tone = node('BiquadFilter', { type: 'lowpass', frequency: 300, Q: 0.7 }, master);
  tone.connect(node('Gain', { gain: 0.55 }, wet));
  const wind = node('Gain', { gain: 0 }, master);
  wind.connect(wet);
  const gale = node('BiquadFilter', { type: 'bandpass', frequency: 420, Q: 0.7 }, wind);
  node('BufferSource', { buffer: hiss, loop: true }, gale).start();

  let chord = -1, voices = null;
  function change(i) {
    chord = i;
    const now = ac.currentTime, [, bass, pad] = CHORDS[i];
    if (voices) { const v = voices; v.g.gain.setTargetAtTime(0, now, 0.9); v.o.forEach((o) => o.stop(now + 6)); }
    const g = node('Gain', { gain: 0 }, tone), o = [];
    g.gain.setTargetAtTime(1, now, 1.1);
    pad.forEach((n, k) => [-7, 6].forEach((detune, s) => {
      const p = node('StereoPanner', { pan: (s ? 0.5 : -0.5) * (k % 2 ? 1 : 0.6) }, node('Gain', { gain: 0.062 }, g));
      o.push(node('Oscillator', { type: 'sawtooth', frequency: hz(n), detune: detune + k }, p));
    }));
    o.push(node('Oscillator', { type: 'sine', frequency: hz(bass) }, node('Gain', { gain: 0.06 }, g)));
    o.push(node('Oscillator', { type: 'triangle', frequency: hz(bass) * 2 }, node('Gain', { gain: 0.075 }, g))); // the octave above, for speakers that have no bass
    o.forEach((x) => x.start(now));
    voices = { g, o };
  }

  // ---- what sounds once
  function ring(f, { level = 0.03, decay = 1.2, pan = 0, ratio = 3.01, index = 0.6, late = 0 } = {}) {
    const t = ac.currentTime + 0.01 + late, g = node('Gain', { gain: 0 }), p = node('StereoPanner', { pan });
    g.connect(p); p.connect(master); p.connect(wet);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(level, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
    const c = node('Oscillator', { frequency: f }, g), m = node('Oscillator', { frequency: f * ratio }), mg = node('Gain', { gain: f * index });
    m.connect(mg); mg.connect(c.frequency);
    mg.gain.setValueAtTime(f * index, t);
    mg.gain.exponentialRampToValueAtTime(1, t + decay * 0.8);
    [c, m].forEach((x) => { x.start(t); x.stop(t + decay + 0.05); });
  }
  function sweep(dur, from, to, level) {
    const t = ac.currentTime, g = node('Gain', { gain: 0 }), f = node('BiquadFilter', { type: 'bandpass', Q: 0.9, frequency: from }, g);
    g.connect(master); g.connect(wet);
    f.frequency.setValueAtTime(from, t);
    f.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(level, t + dur * 0.45);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const s = node('BufferSource', { buffer: hiss, loop: true }, f);
    s.start(t, Math.random()); s.stop(t + dur + 0.05);
  }
  function fall(level, size) {
    const t = ac.currentTime, g = node('Gain', { gain: level }, master), o = node('Oscillator', { frequency: 82 }, g);
    g.connect(node('Gain', { gain: 0.3 }, wet));
    o.frequency.setValueAtTime(82, t);
    o.frequency.exponentialRampToValueAtTime(31, t + size);
    g.gain.setValueAtTime(level, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + size * 1.4);
    o.start(t); o.stop(t + size * 1.5);
  }
  const bell = (...notes) => notes.forEach((n, i) => ring(hz(n), { level: 0.085 / (1 + i * 0.4), decay: 3.4, ratio: 3.5, index: 2.2, pan: i * 0.3 - 0.2, late: i * 0.09 }));

  // moments the film passes through, in either direction
  const CUES = [
    [0.86, () => { sweep(2.2, 160, 1500, 0.05); bell('A4'); }], [1.12, () => { fall(0.3, 0.9); for (let i = 0; i < 5; i++) ring(900 + Math.random() * 2600, { level: 0.02, decay: 0.12, ratio: 1.41, index: 3, pan: Math.random() - 0.5, late: i * 0.05 }); }],
    [2.18, () => { fall(0.62, 1.5); sweep(1.8, 5200, 240, 0.16); for (let i = 0; i < 14; i++) ring(1600 + Math.random() * 4200, { level: 0.016, decay: 0.9, pan: Math.random() * 1.6 - 0.8, late: Math.random() * 0.8 }); }],
    [3.6, () => sweep(1.6, 300, 3600, 0.07)], [4.6, () => sweep(1.6, 3000, 280, 0.07)], [5.2, () => bell('A5', 'E6')],
    [5.7, () => { for (let i = 0; i < 9; i++) ring(620 + i * 70, { level: 0.022, decay: 0.09, ratio: 1.5, index: 2, pan: (i % 3) * 0.4 - 0.4, late: i * 0.085 }); }],
    [6.6, () => sweep(1.8, 260, 2600, 0.06)], [7.0, () => bell('D6', 'A6')], [7.7, () => { sweep(2.0, 240, 4200, 0.1); fall(0.34, 1.2); }],
    ...[8.45, 9.45, 10.45, 11.45].map((t, i) => [t, () => sweep(2.4, 500 + i * 200, 2400 + i * 900, 0.075 + i * 0.012)]),
    [11.62, () => { bell('D5', 'F#5', 'A5'); fall(0.2, 1.4); }], [12.5, () => { fall(0.3, 0.9); bell('A5'); }], [13.8, () => bell('F#5')], [14.85, () => bell('D5', 'A5', 'D6')],
  ];

  let live = false, was = null, told = 0, next = 0;
  return {
    on() { live = true; if (!offline) ac.resume(); master.gain.setTargetAtTime(0.85, ac.currentTime, 0.5); },
    off() { live = false; master.gain.setTargetAtTime(0, ac.currentTime, 0.12); setTimeout(() => { if (!live) ac.suspend(); }, 900); },
    /** the tab went away, or came back */
    hush(yes) { if (live) { if (yes) ac.suspend(); else ac.resume(); } },
    /** every frame: where the film is, how fast it moves, how far the stone is held open */
    follow(t, v, hold) {
      if (!live) return;
      const now = ac.currentTime, speed = Math.min(1, Math.abs(v) * 1.1);
      let i = 0;
      while (i + 1 < CHORDS.length && t >= CHORDS[i + 1][0]) i++;
      if (i !== chord) change(i);
      if (was !== null) for (const [at, play] of CUES) if ((was < at) !== (t < at) && Math.abs(t - was) < 0.8) play();
      was = t;
      if (now - told > 0.05) {
        told = now;
        const sun = t < 2 ? 0.12 + t * 0.18 : t < 8 ? 0.42 : Math.min(1, 0.36 + (t - 8) * 0.16);
        tone.frequency.setTargetAtTime(360 + 2500 * sun ** 1.3 + 1500 * hold + 600 * speed, now, 0.35);
        wind.gain.setTargetAtTime(0.02 + 0.085 * speed, now, 0.3);
        gale.frequency.setTargetAtTime(340 + 900 * speed, now, 0.4);
      }
      // the crystals: a few in the still air, many when they are on the move
      const many = t > 2 && t < 8.2 ? 1 : 0.3;
      if (now > next) {
        next = now + 0.07 + Math.random() * (0.9 / (0.35 + 5 * speed * many + 2 * hold));
        const notes = CHORDS[chord][3], n = hz(notes[Math.floor(Math.random() * notes.length)]) * (Math.random() < 0.25 ? 2 : 1);
        ring(n, { level: 0.012 + 0.024 * many * (0.3 + speed) + 0.016 * hold, decay: 0.8 + Math.random() * 1.4, pan: Math.random() * 1.6 - 0.8 });
      }
    },
  };
}
