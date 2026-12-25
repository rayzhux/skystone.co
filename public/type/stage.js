// The stage: one full-window WebGL2 canvas that draws everything set large. Each frame the scenes describe flat shapes
// back to front (fields, letters, lines, the dot); they all go into a single triangle strip and a single draw call.
import { Pen, draw as drawGlyph, stems } from './glyphs.js';

const VERT = `#version 300 es
layout(location = 0) in vec2 aPos;
layout(location = 1) in vec4 aColor;
uniform vec2 uRes;
out vec4 vColor;
void main() {
  gl_Position = vec4(aPos.x / uRes.x * 2.0 - 1.0, 1.0 - aPos.y / uRes.y * 2.0, 0.0, 1.0);
  vColor = aColor;
}`;

// a breath of grain: it keeps the sky's gradient from banding and gives the flat fields the tooth of printed paper
const FRAG = `#version 300 es
precision highp float;
in vec4 vColor;
out vec4 outColor;
float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
void main() {
  float n = hash(floor(gl_FragCoord.xy)) - 0.5;
  outColor = vec4(vColor.rgb + n * 0.022, vColor.a);
}`;

export class Stage {
  constructor(canvas) {
    const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('webgl2-unavailable');
    this.canvas = canvas;
    this.gl = gl;
    this.pen = new Pen();
    this.small = new Pen(1e9);
    this.small.smooth = 0.9;
    this.w = this.h = 1;
    this.scale = 1;
    this.room(1 << 16);
    this.setup();
  }

  setup() {
    const gl = this.gl;
    const make = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || 'shader');
      return s;
    };
    const p = gl.createProgram();
    gl.attachShader(p, make(gl.VERTEX_SHADER, VERT));
    gl.attachShader(p, make(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'link');
    this.uRes = gl.getUniformLocation(p, 'uRes');
    gl.useProgram(p);
    this.vbo = gl.createBuffer();
    gl.bindVertexArray(gl.createVertexArray());
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 12, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.UNSIGNED_BYTE, true, 12, 8);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.disable(gl.CULL_FACE);
    this.uploaded = 0;
  }

  room(vertices) {
    const buf = new ArrayBuffer(vertices * 12);
    const f = new Float32Array(buf), u = new Uint32Array(buf);
    if (this.f) f.set(this.f);
    this.buf = buf;
    this.f = f;
    this.u = u;
    this.cap = vertices;
  }

  resize(w, h, scale) {
    this.w = w;
    this.h = h;
    this.scale = scale;
    const W = Math.round(w * scale), H = Math.round(h * scale);
    if (this.canvas.width !== W || this.canvas.height !== H) {
      this.canvas.width = W;
      this.canvas.height = H;
    }
  }

  begin() { this.n = 0; }

  end() {
    const gl = this.gl;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.uniform2f(this.uRes, this.w, this.h);
    const bytes = this.n * 12;
    if (bytes > this.uploaded) {
      this.uploaded = this.buf.byteLength;
      gl.bufferData(gl.ARRAY_BUFFER, this.uploaded, gl.DYNAMIC_DRAW);
    }
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, new Uint8Array(this.buf, 0, bytes));
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, this.n);
  }

  // ---------------------------------------------------------------- vertices
  /** Starts a strip: repeats the last vertex and the new one, so strips do not join up. */
  start(x, y, c) {
    if (this.n + 4096 > this.cap) this.room(this.cap * 2);
    const n = this.n;
    if (n) {
      const i = n * 3, f = this.f, u = this.u;
      f[i] = f[i - 3]; f[i + 1] = f[i - 2]; u[i + 2] = u[i - 1];
      this.n++;
      this.vert(x, y, c);
    }
    this.vert(x, y, c);
  }

  vert(x, y, c) {
    const i = this.n++ * 3;
    this.f[i] = x;
    this.f[i + 1] = y;
    this.u[i + 2] = c;
  }

  // ---------------------------------------------------------------- shapes
  rect(x0, y0, x1, y1, c, c2 = c) {
    this.start(x0, y0, c);
    this.vert(x1, y0, c);
    this.vert(x0, y1, c2);
    this.vert(x1, y1, c2);
  }

  disc(x, y, rx, ry, c, turn = 0) {
    if (rx < 0.2 || ry < 0.2) return;
    const k = Math.min(140, Math.max(14, Math.ceil(Math.sqrt(Math.max(rx, ry)) * 5)));
    const cs = Math.cos(turn), sn = Math.sin(turn);
    for (let i = 0; i <= k; i++) {
      const a = (i / k) * Math.PI;
      const u = Math.cos(a) * rx, v = Math.sin(a) * ry;
      const ax = x + u * cs - v * sn, ay = y + u * sn + v * cs;
      const bx = x + u * cs + v * sn, by = y + u * sn - v * cs;
      if (i) this.vert(ax, ay, c); else this.start(ax, ay, c);
      this.vert(bx, by, c);
    }
  }

  /** A box with round corners; r may be as much as half its shorter side. */
  pill(x0, y0, x1, y1, r, c) {
    r = Math.max(0, Math.min(r, (x1 - x0) / 2, (y1 - y0) / 2));
    const k = 22, e = 0.86;
    for (let i = 0; i <= k; i++) {
      const a = (i / k) * Math.PI * 0.5;
      const u = x0 + r * (1 - Math.pow(Math.max(0, Math.cos(a)), e)), v = r * (1 - Math.pow(Math.sin(a), e));
      if (i) this.vert(u, y0 + v, c); else this.start(u, y0 + v, c);
      this.vert(u, y1 - v, c);
    }
    for (let i = 0; i <= k; i++) {
      const a = (i / k) * Math.PI * 0.5, u = x1 - r * (1 - Math.pow(Math.sin(a), e)), v = r * (1 - Math.pow(Math.max(0, Math.cos(a)), e));
      this.vert(u, y0 + v, c);
      this.vert(u, y1 - v, c);
    }
  }

  /** Everything between two curves (functions of x). */
  field(top, bottom, x0, x1, c, n = 48) {
    for (let i = 0; i <= n; i++) {
      const x = x0 + ((x1 - x0) * i) / n, a = top(x), b = Math.max(a, bottom(x));
      if (i) this.vert(x, a, c); else this.start(x, a, c);
      this.vert(x, b, c);
    }
  }

  /** A curve (function of x) drawn as a rule. */
  rule(y, x0, x1, thick, c, n = 96) {
    for (let i = 0; i <= n; i++) {
      const x = x0 + ((x1 - x0) * i) / n, v = y(x);
      if (i) this.vert(x, v - thick / 2, c); else this.start(x, v - thick / 2, c);
      this.vert(x, v + thick / 2, c);
    }
  }

  /** A free ribbon: points [x, y, half thickness, …] along a path. */
  ribbon(p, n, c) {
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - 1) * 3, b = Math.min(n - 1, i + 1) * 3, j = i * 3;
      let dx = p[b] - p[a], dy = p[b + 1] - p[a + 1];
      const l = Math.hypot(dx, dy) || 1;
      dx = (dx / l) * p[j + 2]; dy = (dy / l) * p[j + 2];
      if (i) this.vert(p[j] - dy, p[j + 1] + dx, c); else this.start(p[j] - dy, p[j + 1] + dx, c);
      this.vert(p[j] + dy, p[j + 1] - dx, c);
    }
  }

  /**
   * One letter, poured between two curves.
   *   ch, x, w     the character and its cell
   *   top, bottom  functions of x
   *   s, t, round  stems in px, and how round the corners are (0…1)
   *   c            packed colour
   *   fx           optional: grow (px added to each side of every stroke), near {x, y, r, a} (extra growth around a
   *                point), warp(x, y, out) (moves every vertex), part(i, strips, out) (moves whole strokes)
   */
  letter(ch, x, w, top, bottom, s, t, round, c, fx = null) {
    const mid = x + w / 2, h = bottom(mid) - top(mid);
    if (h < 0.75 || w < 0.75) return;
    const pen = this.pen.reset();
    drawGlyph(pen, ch, w, h, s, t, round);
    const { v, starts, strips } = pen;
    const grow = fx?.grow || 0, near = fx?.near, warp = fx?.warp, part = fx?.part;
    const out = OUT;
    for (let i = 0; i < strips; i++) {
      const a = starts[i], b = starts[i + 1];
      if (part) { PART.dx = PART.dy = PART.turn = 0; PART.k = 1; part(i, strips, PART); }
      let cx = 0, cy = 0, cs = 1, sn = 0;
      if (part && (PART.turn || PART.k !== 1)) {
        for (let j = a; j < b; j += 4) { cx += v[j] + v[j + 2]; cy += v[j + 1] + v[j + 3]; }
        const m = (b - a) / 2;
        cx /= m; cy /= m;
        cs = Math.cos(PART.turn) * PART.k; sn = Math.sin(PART.turn) * PART.k;
      }
      for (let j = a; j < b; j += 4) {
        let lx = v[j], ly = v[j + 1], rx = v[j + 2], ry = v[j + 3];
        if (part) {
          if (sn || cs !== 1) {
            let px = lx - cx, py = ly - cy;
            lx = cx + px * cs - py * sn; ly = cy + px * sn + py * cs;
            px = rx - cx; py = ry - cy;
            rx = cx + px * cs - py * sn; ry = cy + px * sn + py * cs;
          }
          lx += PART.dx; ly += PART.dy; rx += PART.dx; ry += PART.dy;
        }
        lx += x; rx += x;
        const tl = top(lx), tr = lx === rx ? tl : top(rx);
        ly = tl + (ly / h) * (bottom(lx) - tl);
        ry = tr + (ry / h) * (bottom(rx) - tr);
        if (grow || near) {
          let g = grow;
          if (near) {
            const ex = (lx + rx) / 2 - near.x, ey = (ly + ry) / 2 - near.y;
            g += near.a * Math.exp(-(ex * ex + ey * ey) / (near.r * near.r));
          }
          let dx = lx - rx, dy = ly - ry;
          const l = Math.hypot(dx, dy);
          if (l > 0.01) {
            if (g < 0) g = Math.max(g, -l * 0.42);
            dx = (dx / l) * g; dy = (dy / l) * g;
            lx += dx; ly += dy; rx -= dx; ry -= dy;
          }
          // the ends of a stroke grow too
          if (g > 0 && (j === a || j === b - 4) && b - a > 4) {
            const o = j === a ? a + 4 : b - 8;
            let ux = v[j] + v[j + 2] - v[o] - v[o + 2], uy = v[j + 1] + v[j + 3] - v[o + 1] - v[o + 3];
            const m = Math.hypot(ux, uy) || 1;
            ux = (ux / m) * g; uy = (uy / m) * g;
            lx += ux; ly += uy; rx += ux; ry += uy;
          }
        }
        if (warp) {
          warp(lx, ly, out); lx = out.x; ly = out.y;
          warp(rx, ry, out); rx = out.x; ry = out.y;
        }
        if (j === a) this.start(lx, ly, c); else this.vert(lx, ly, c);
        this.vert(rx, ry, c);
      }
    }
  }

  /** A small letter, for pages of them: no curves to follow, as few points as it can be drawn with. */
  tiny(ch, x, y, w, h, weight, c) {
    const pen = this.small.reset();
    stems(weight, w, h, Math.min(1, w * 0.08), ST);
    drawGlyph(pen, ch, w, h, ST[0], ST[1], 1);
    const { v, starts, strips } = pen;
    for (let i = 0; i < strips; i++) {
      const a = starts[i], b = starts[i + 1];
      this.start(v[a] + x, v[a + 1] + y, c);
      this.vert(v[a + 2] + x, v[a + 3] + y, c);
      for (let j = a + 4; j < b; j += 4) { this.vert(v[j] + x, v[j + 1] + y, c); this.vert(v[j + 2] + x, v[j + 3] + y, c); }
    }
  }
}

const ST = [0, 0];
const OUT = { x: 0, y: 0 };
const PART = { dx: 0, dy: 0, turn: 0, k: 1 };
