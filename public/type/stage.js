// The stage: one full-window WebGL2 canvas that draws everything set large. Each frame the scenes describe flat shapes
// back to front (fields, letters, lines, the dot); they all go into a single triangle strip and a single draw call.
import { Shapes } from './shapes.js';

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

export class Stage extends Shapes {
  /** see: whether the page behind the canvas shows where nothing is drawn. */
  constructor(canvas, { see = false } = {}) {
    super();
    this.see = see;
    const gl = canvas.getContext('webgl2', { antialias: true, alpha: see, depth: false, stencil: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('webgl2-unavailable');
    this.canvas = canvas;
    this.gl = gl;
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
    if (this.see) { gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); }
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
}
