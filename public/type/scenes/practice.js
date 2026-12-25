// The practice: a headline in four elastic rows, a paragraph read out by the dot, how the firm works, and four facts.
import { Word } from '../word.js';
import { Line } from '../line.js';
import { pluck } from '../pointer.js';
import { clamp, lerp, step, range, smooth, outCubic, Spring, alpha } from '../math.js';

// ---------------------------------------------------------------- Clear advice. Carried through.
export function headline(k) {
  const { stage, pointer, dot, INK, $ } = k;
  const rows = ['CLEAR', 'ADVICE●', 'CARRIED', 'THROUGH●'].map((t) => ({ word: new Word(t), h: new Spring(0, 2.1, 0.62) }));
  const lines = rows.map(() => new Line({ period: 0.42, damping: 3 })); // lines[i] is the bottom of row i
  const lede = $('.lede');

  const area = () => k.H - k.N - k.M;
  const share = (i, p) => {
    const four = step(p, 0.24, 0.44), gone = step(p, 0.66 + i * 0.035, 0.82 + i * 0.045);
    return (i < 2 ? lerp(0.5, 0.25, four) : lerp(0, 0.25, four)) * (1 - gone);
  };

  return {
    rest: 0.22,

    size() {
      // where the first sentence ends, for the dot that is on its way here
      const w = rows[1].word;
      w.f.fill(1);
      w.layout(k.M, k.W - k.M, k.G);
      const i = w.chars.length - 1, r = Math.min(w.wd[i] * 0.5, w.unit * 0.24);
      k.marks.advice = { x: w.x[i] + w.wd[i] / 2, y: k.N + area() - r, r };
    },

    enter(dir) {
      if (dir < 0) rows.forEach((r) => r.h.set(0));
      else rows.forEach((r, i) => r.h.set(area() * share(i, 0)));
    },

    frame(p, dt) {
      const { W, H, N, M, G, R, now } = k;
      const shut = 1 - step(p, 0.0, 0.2);
      stage.rect(0, 0, W, k.VH, INK.paper);
      if (shut > 0.475) k.ink(INK.paper, INK.stone); else k.ink(INK.stone, INK.paper);
      k.dotInk = INK.sun;

      const a = area(), near = pointer.active;
      let y = N;
      rows.forEach((r, i) => {
        const to = a * share(i, p);
        if (k.snap) r.h.set(to); else r.h.step(dt, to);
        y += Math.max(0, r.h.x);
        const L = lines[i];
        L.place(y, W);
        if (k.snap) L.flat();
        L.push = clamp(-k.jolt * 0.3, -7000, 7000);
        if (i < 3 && r.h.x > 40 && rows[i + 1].h.x > 40 && shut < 0.1) {
          const s = pluck(L, pointer, { max: Math.min(H * 0.08, r.h.x * 0.4), now });
          if (s) k.sound?.pluck(i + 1, s / (H * 0.08), pointer.x / W);
        }
      });

      // the dot hops from the first full stop to the second, and leaves a printed one behind
      const hop = range(p, 0.3, 0.46), e = smooth(hop), A = rows[1].word.dot, B = rows[3].word.dot;

      let top = () => N, half = R / 2;
      rows.forEach((r, i) => {
        const L = lines[i], h = r.h.x;
        const above = i ? lines[i - 1] : null;
        top = above ? (x) => above.at(x) + half : () => N;
        const low = (x) => L.at(x) - half * (1 - shut);
        if (near && pointer.y > (above ? above.y : N) && pointer.y < L.y) r.word.lean(pointer.x, 0.8, W * 0.12);
        else r.word.rest();
        r.word.step(dt);
        r.word.layout(M, W - M, G);
        if (h > 6) {
          r.word.draw(stage, top, low, clamp(0.94 + 0.06 * Math.sin(i)), INK.stone, { solid: shut, gap: G + R, hair: 2 });
        }
      });
      if (shut > 0.02) {
        // the strip under the navigation and the space after the last letter close with the words
        stage.rect(0, 0, W, N * step(shut, 0.25, 0.7), INK.stone);
        stage.rect(lerp(W, A.x - A.w, step(shut, 0.2, 0.75)), lines[0].y - R, W, k.VH, INK.stone);
      }
      if (shut > 0.97) stage.rect(0, 0, W, k.VH, alpha(INK.stone, range(shut, 0.97, 1)));

      if (hop > 0.02 && rows[1].h.x > 8) stage.disc(A.x, A.y, A.r * outCubic(range(hop, 0.02, 0.3)), A.r * outCubic(range(hop, 0.02, 0.3)), INK.stone);

      // out of the last row, and down to the first word of the paragraph
      const off = range(p, 0.74, 1), first = k.marks.lede || { x: W * 0.3, y: H * 0.4, r: 14 };
      let x, z, r;
      if (off > 0) {
        x = lerp(B.x, first.x, smooth(off)); z = lerp(Math.min(B.y, H - B.r - M), first.y, off * off) - Math.sin(off * Math.PI) * H * 0.1; r = lerp(B.r, first.r, off);
      } else {
        x = lerp(A.x, B.x, e); z = lerp(A.y, B.y, e) - Math.sin(e * Math.PI) * H * 0.16; r = lerp(A.r || k.marks.advice.r, B.r || A.r, e);
      }
      dot.size.to = r;
      if (k.snap) { dot.x = x; dot.y = z; dot.size.set(r); }
      dot.follow(x, z, dt, 4.6, 0.72);
      lines.forEach((L) => L.step(dt));

      k.show(lede, step(p, 0.84, 1), 0, (1 - outCubic(range(p, 0.82, 1))) * H * 0.14);
    },
  };
}

// ---------------------------------------------------------------- the paragraph, read out by the dot
export function lede(k) {
  const { stage, dot, INK, $ } = k;
  const el = $('.lede');
  const text = el.textContent.trim();
  // every word on its own, so each can take the weight of the dot; the sentence stays whole for screen readers
  el.setAttribute('aria-label', text);
  el.setAttribute('role', 'paragraph');
  el.textContent = '';
  const words = text.split(/\s+/).map((w, i) => {
    const s = document.createElement('span');
    s.setAttribute('aria-hidden', 'true');
    s.className = 'lw';
    s.textContent = w;
    if (i) el.append(' ');
    el.append(s);
    return { el: s, w, x: 0, y: 0, press: 0, v: 0, lit: null };
  });
  let r = 14, size = 60;

  return {
    size() {
      size = parseFloat(getComputedStyle(el).fontSize);
      r = clamp(size * 0.2, 7, 17);
      const was = el.style.transform;
      el.style.transform = 'none';
      const range = document.createRange();
      for (const q of words) {
        // it lands on a letter, and on the real height of that letter
        const node = q.el.firstChild, n = q.w.replace(/[.,]$/, '').length, i = Math.floor((n - 1) / 2), ch = q.w[i];
        range.setStart(node, i);
        range.setEnd(node, i + 1);
        const b = range.getBoundingClientRect(), box = q.el.getBoundingClientRect();
        q.x = b.left + b.width / 2;
        q.y = box.top + box.height * 0.5 + size * (/[acegmnopqrsuvwxyz]/.test(ch) ? -0.16 : /[A-Z]/.test(ch) ? -0.34 : /[it]/.test(ch) ? -0.31 : -0.4);
        q.right = box.right;
        q.base = box.top + box.height * 0.5 + size * 0.27;
      }
      el.style.transform = was;
      k.marks.lede = { x: words[0].x, y: words[0].y - r, r };
      const last = words[words.length - 1];
      k.marks.ledeEnd = { x: last.right - size * 0.12, y: last.base - size * 0.07, r: size * 0.085 };
    },

    leave() { words.forEach((q) => { q.el.style.transform = ''; q.press = q.v = 0; }); },

    frame(p, dt) {
      const { W, H } = k;
      stage.rect(0, 0, W, k.VH, INK.paper);
      k.ink(INK.stone, INK.paper);
      const read = range(p, 0.0, 0.8), n = words.length, f = read * n, i = Math.min(n - 1, Math.floor(f)), q = f - Math.floor(f);
      const done = read >= 1;

      words.forEach((w, j) => {
        const lit = j <= (done ? n : i);
        if (w.lit !== lit) { w.lit = lit; w.el.classList.toggle('is-read', lit); }
        const to = j === i && !done && q < 0.3 ? size * 0.075 : 0;
        w.v += ((to - w.press) * 900 - w.v * 26) * dt;
        w.press += w.v * dt;
        if (Math.abs(w.press) > 0.05 || w.moved) {
          w.moved = Math.abs(w.press) > 0.05;
          w.el.style.transform = w.moved ? `translateY(${w.press.toFixed(2)}px)` : '';
        }
      });

      // the hop from this word to the next: straight across, up and over
      const a = words[i], b = i + 1 < n ? words[i + 1] : null, end = k.marks.ledeEnd;
      const to = b ? { x: b.x, y: b.y - r, r } : end, from = { x: a.x, y: a.y - r };
      let x, y, rad = r;
      if (done) { x = end.x; y = end.y; rad = end.r; } else {
        const far = Math.hypot(to.x - from.x, to.y - from.y), lift = clamp(far * 0.34, size * 0.32, size * 1.25);
        x = lerp(from.x, to.x, q);
        y = lerp(from.y, to.y, q) - 4 * q * (1 - q) * lift;
        if (!b) rad = lerp(r, end.r, q);
      }
      dot.size.to = rad;
      if (k.snap) dot.size.set(rad);
      dot.at(x, y, dt);

      const out = step(p, 0.91, 1);
      k.show(el, 1 - out, 0, -out * H * 0.1);
    },
  };
}

// ---------------------------------------------------------------- how the work is done
// "It ends when the work is done, not when the report is filed." So FILED stands on the line, as thin as paper, until the
// dot comes down on it. DONE comes up in its place, and the dot is its full stop.
export function terms(k) {
  const { stage, pointer, dot, INK, $ } = k;
  const el = $('.terms'), rule = new Line({ period: 0.4, damping: 2.6 }), lid = new Line({ period: 0.36, damping: 3 });
  const filed = new Word('FILED'), done = new Word('DONE●');
  const paper = new Spring(0, 1.9, 0.62), stone = new Spring(0, 1.7, 0.44); // how tall each of them stands
  const FILED = 0, UP = 1, DOWN = 2, DONE = 3; // the dot rolls on the word, jumps, comes down through it, and stops
  let y = 0, act = FILED, air = 0, letter = 0; // letter: which one it is on, F or E
  const g = () => 3000 * (k.H / 900), r = () => clamp(k.H * 0.024, 11, 22);

  return {
    size() { y = Math.round(el.offsetTop - clamp(k.H * 0.06, 26, 60)); },

    enter(dir) {
      rule.flat();
      lid.flat();
      paper.set(0);
      stone.set(0);
      act = dir < 0 ? DONE : FILED;
      air = 0;
      letter = 0;
      if (dir > 0) dot.leap(k.W * 0.12, y - (y - k.N) * 0.6, g(), 0.5);
    },

    frame(p, dt) {
      const { W, H, N, M, G, R, pad, now } = k;
      stage.rect(0, 0, W, k.VH, INK.paper);
      k.ink(INK.stone, INK.paper);
      const on = step(p, 0, 0.1), out = step(p, 0.88, 1), rad = r();
      const foot = lerp(y, k.marks.facts, out); // in the end the line goes to where the next letters come from
      const thin = Math.max(20, y - N - rad * 3.2), full = Math.max(20, foot - N - R);

      rule.place(foot, W);
      rule.push = lid.push = clamp(-k.jolt * 0.3, -7000, 7000);
      const s = pluck(rule, pointer, { max: H * 0.09, now });
      if (s) k.sound?.pluck(4, s / (H * 0.09), pointer.x / W);

      // ---- which word it is
      const over = p > (act === FILED ? 0.42 : 0.36);
      if (k.snap) {
        act = over ? DONE : FILED;
        air = 0;
        paper.set(over ? 0 : thin * on);
        stone.set(over ? full * (1 - out) : 0);
        rule.flat();
        lid.flat();
      } else if (!over) {
        // scrolling back: the report stands up again, and the dot jumps clear of it
        if (act !== FILED) { act = FILED; letter = 3; dot.leap(filed.x[3] + filed.wd[3] / 2, foot - thin - rad, g(), 0.6); }
      } else if (act === FILED) { act = UP; dot.on = null; dot.vy = -Math.sqrt(2 * g() * rad * 3.4); }

      if (act === DOWN) {
        // the dot takes the word down with it: first where it lands, then all of it
        const q = clamp((dot.y + dot.r - (foot - thin)) / thin);
        paper.set(thin * (1 - q * lerp(0.45, 1, q)));
        lid.place(foot - paper.x, W);
        lid.hold(dot.x, dot.y + dot.r - lid.y);
      } else {
        if (!k.snap) { paper.step(dt, act === DONE ? 0 : thin * on); stone.step(dt, act === DONE ? full * (1 - out) : 0); }
        if (act !== DONE && stone.x < 0) stone.set(0);
        lid.place(foot - (act === DONE ? Math.max(0, stone.x) : paper.x), W);
      }

      // springing up, the letters stop just short of the navigation
      const near = pointer.active && pointer.y > lid.y && pointer.y < foot, feet = (x) => rule.at(x) - R * 0.5;
      const top = (x) => { const t = Math.min(lid.at(x), feet(x) - 1), o = N - t; return o > 0 ? N - Math.tanh(o / 60) * N * 0.3 : t; };
      if (near && act !== DONE) filed.lean(pointer.x, 0.8, W * 0.12); else filed.rest();
      filed.step(dt);
      filed.layout(M, W - M, G);
      if (act !== DONE && paper.x > 12) {
        filed.draw(stage, top, feet, 0, INK.stone, { hair: clamp(Math.min(W, H * 1.4) * 0.0026, 1.8, 4.5) });
      }
      done.rest();
      if (near && act === DONE) done.lean(pointer.x, 0.6, W * 0.12);
      done.step(dt);
      done.layout(M, W - M, G);
      if (stone.x > 8) done.draw(stage, act === DONE ? top : (x) => feet(x) - stone.x, feet, 1, INK.stone);

      // ---- the dot
      const i = done.chars.length - 1, stop = Math.min(done.wd[i] * 0.5, done.unit * 0.24, full * 0.42);
      const last = { x: done.x[i] + done.wd[i] / 2, y: feet(done.x[i]) - stop };
      if (act === FILED) {
        dot.size.to = rad;
        const q = p > 0.24 ? 3 : 0, home = filed.x[q] + filed.wd[q] / 2;
        if (q !== letter) { letter = q; if (!k.snap) dot.leap(home, lid.y - rad, g(), 0.55); }
        if (k.snap) { dot.x = home; dot.y = lid.y - rad; dot.vx = dot.vy = 0; dot.size.set(rad); }
        const flying = !dot.on;
        dot.ride(lid, dt, { g: g(), home, min: pad + dot.r, max: W - pad - dot.r, pull: 9, drag: 4, ceil: rad * 0.5 });
        if (flying && dot.on) dot.vx *= 0.3; // it lands where it meant to, and stays there
      } else if (act === UP) {
        dot.vx *= Math.exp(-5 * dt);
        dot.fall(g(), dt);
        if (dot.vy > 0 && dot.y + dot.r > lid.at(dot.x)) act = DOWN;
      } else if (act === DOWN) {
        dot.vx *= Math.exp(-5 * dt);
        dot.fall(g() * 3.4, dt);
        if (dot.y + dot.r > foot) {
          act = DONE;
          dot.y = foot - dot.r;
          dot.squash.v += 7;
          rule.hit(dot.x, dot.vy * 0.55, 0.05);
          k.sound?.land(0.9);
          paper.set(0);
          stone.set(0);
          lid.flat().hit(dot.x, -H * 3.4, 0.09); // the letters nearest to it come up first
          air = 0.6;
          dot.leap(last.x, last.y, g(), air);
        }
      } else {
        const small = lerp(stop, k.marks.factsDot, out);
        dot.size.to = small;
        if (k.snap) { dot.x = last.x; dot.y = last.y; dot.vx = dot.vy = 0; dot.size.set(small); }
        if (air > 0) { air -= dt; dot.fall(g(), dt); } else dot.follow(last.x, feet(last.x) - dot.r, dt, 5, 0.6);
      }
      rule.step(dt);
      lid.step(dt);
      stage.rule(rule.at, lerp(W / 2, pad, on), lerp(W / 2, W - pad, on), clamp(W * 0.0018, 1.6, 2.6), alpha(INK.stone, 1 - range(p, 0.97, 1)));
      const read = 1 - step(p, 0.84, 0.91);
      k.show(el, on * read, 0, (1 - outCubic(on)) * 60);
    },
  };
}

// ---------------------------------------------------------------- four facts, four elastic columns: the one that has the dot turns to stone, the rest are drawn in sky
export function facts(k) {
  const { stage, pointer, dot, INK, $, $$ } = k;
  const el = $('.facts'), items = $$('.facts > div');
  const cells = [['DUBAI', 1.8], ['2024', 1.55], ['4', 1], ['2', 1]].map(([t, base]) => ({ word: new Word(t), base, wide: new Spring(base, 1.9, 0.6), heavy: new Spring(1, 2.2, 0.8) }));
  const tall = [0, 1, 2].map(() => new Spring(1, 1.9, 0.6)); // the rows, on a narrow window
  const lid = new Line({ period: 0.4, damping: 3.2 });
  const g = () => 3000 * (k.H / 900), r = () => clamp(k.H * 0.03, 12, 28), hair = () => clamp(Math.min(k.W, k.H * 1.4) * 0.0026, 1.8, 4.5);
  const set = (spring, to, dt) => (k.snap ? spring.set(to) : spring.step(dt, to));
  let label = 60;

  return {
    size() {
      label = Math.max(r() * 2.6, Math.max(...items.map((i) => i.offsetHeight)) + clamp(k.H * 0.03, 14, 30));
      k.marks.facts = k.portrait || k.W < 860 ? k.N + r() : k.H - k.M - label;
      k.marks.factsDot = r();
    },
    enter(dir) { if (dir < 0) dot.y = Math.min(dot.y, k.H * 0.3); },
    frame(p, dt) {
      const { W, H, N, M, G, R, now } = k, stacked = k.portrait || W < 860;
      stage.rect(0, 0, W, k.VH, INK.paper);
      k.ink(INK.stone, INK.paper);
      const up = outCubic(range(p, 0, 0.2)), away = step(p, 0.84, 1);
      const y0 = N + r() * (stacked ? 1 : 2.4), y1 = H - M;
      const live = clamp(Math.floor(range(p, 0.12, 0.84) * 4), 0, 3);
      let pick = live;

      if (!stacked) {
        const low = y1 - label;
        const top = lerp(low, y0, up), floor = lerp(low, N, away), roof = lerp(top, N, away);
        lid.place(roof, W);
        const near = pointer.active && pointer.y > N && pointer.y < H;
        if (near) cells.forEach((c, i) => { if (pointer.x >= (c.x0 ?? 0) - R && pointer.x < (c.x1 ?? 0) + R) pick = i; });
        let sum = 0;
        cells.forEach((c, i) => {
          set(c.wide, c.base * (i === pick ? 1.9 : 1), dt);
          set(c.heavy, i === pick || away > 0 ? 1 : 0, dt);
          sum += c.wide.x;
        });
        const room = W - 2 * k.pad - 3 * (R * 3);
        let x = k.pad;
        if (away < 0.5) { const s = pluck(lid, pointer, { max: H * 0.07, now }); if (s) k.sound?.pluck(5, s / (H * 0.07), pointer.x / W); }
        const c = cells[pick], dx = (c.x0 ?? W / 2) + ((c.x1 ?? W / 2) - (c.x0 ?? W / 2)) / 2;
        dot.size.to = r();
        if (k.snap) { dot.x = dx; dot.y = roof - r(); dot.vx = dot.vy = 0; dot.size.set(r()); }
        if (away < 0.02) dot.ride(lid, dt, { g: g(), home: dx, min: k.pad + dot.r, max: W - k.pad - dot.r, pull: 14, drag: 4, ceil: r() * 0.5 });
        else dot.follow(W * 0.5, lerp(roof, H * 0.35, away), dt, 3, 0.8);
        lid.step(dt);
        cells.forEach((q, i) => {
          const w = (q.wide.x / sum) * room;
          q.x0 = x; q.x1 = x + w;
          if (near && i === pick) q.word.lean(pointer.x, 0.5, w * 0.4); else q.word.rest();
          q.word.step(dt);
          q.word.layout(x, x + w, Math.min(G, w * 0.03));
          if (floor - roof > 4) q.word.draw(stage, lid.at, () => floor, clamp(q.heavy.x), INK.stone, { hair: hair() });
          k.show(items[i], up * (1 - step(p, 0.8, 0.9)), x, low + clamp(H * 0.02, 10, 20));
          x += w + R * 3;
        });
      } else {
        // three rows on a narrow window, the last two facts side by side: the one being read stands tall
        const rows = [[0], [1], [2, 3]], row = Math.min(live, 2), all = y1 - y0 - label * 3;
        rows.forEach((_, j) => set(tall[j], j === row ? 1.8 : 1, dt));
        const sum = tall[0].x + tall[1].x + tall[2].x;
        let y = y0, at = null;
        rows.forEach((row, j) => {
          const h = (tall[j].x / sum) * all * up * (1 - away), top = y, room = W - 2 * k.pad - (row.length - 1) * R * 2;
          for (const i of row) {
            set(cells[i].wide, row.length > 1 && live > 1 && i === live ? 1.7 : 1, dt);
            set(cells[i].heavy, i === live || away > 0 ? 1 : 0, dt);
          }
          const share = row.reduce((n, i) => n + cells[i].wide.x, 0);
          let x = k.pad;
          for (const i of row) {
            const q = cells[i], w = (q.wide.x / share) * room;
            q.word.rest();
            q.word.layout(x, x + w, G);
            if (h > 4) q.word.draw(stage, () => top, () => top + h, clamp(q.heavy.x), INK.stone, { hair: hair() });
            k.show(items[i], up * (1 - step(p, 0.8, 0.9)), x, top + h + 8);
            if (i === live) at = { x: x + w - r(), y: top + h + Math.max(label * 0.44, r() * 1.2) };
            x += w + R * 2;
          }
          y += h + label;
        });
        dot.size.to = r();
        dot.follow(at.x, lerp(at.y, H * 0.35, away), dt, 3, 0.62);
      }
      k.show(el, 1);
    },
  };
}
