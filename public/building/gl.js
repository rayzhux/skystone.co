// Thin WebGL2 helpers.

// `real`: only take a real graphics card, because a building drawn by the processor would make the page slow
export function context(canvas, real) {
  const gl = canvas.getContext('webgl2', { failIfMajorPerformanceCaveat: !!real, antialias: true, alpha: false, depth: true, stencil: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
  if (!gl) return null;
  gl.halfFloat = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
  gl.aniso = gl.getExtension('EXT_texture_filter_anisotropic');
  gl.parallel = gl.getExtension('KHR_parallel_shader_compile');
  return gl;
}

const HEAD = '#version 300 es\nprecision highp float;\nprecision highp int;\nprecision highp sampler2DArray;\n';

// Compiling starts at once but nothing waits for it: ask `ready()` before the first draw.
export function program(gl, vs, fs) {
  const sh = [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].map(([type, src]) => {
    const s = gl.createShader(type); gl.shaderSource(s, HEAD + src); gl.compileShader(s); return s;
  });
  const p = gl.createProgram();
  sh.forEach((s) => gl.attachShader(p, s));
  ['aPos', 'aNor', 'aUv', 'aTex', 'aMat'].forEach((n, i) => gl.bindAttribLocation(p, i, n));
  gl.linkProgram(p);
  let u = null;
  const check = () => {
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) {
      throw new Error(sh.map((s) => gl.getShaderInfoLog(s)).join('\n') + gl.getProgramInfoLog(p));
    }
    u = {};
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(p, i); u[a.name.replace('[0]', '')] = gl.getUniformLocation(p, a.name); }
  };
  return {
    ready: () => !!u || !gl.parallel || gl.getProgramParameter(p, gl.parallel.COMPLETION_STATUS_KHR),
    use() { if (!u) check(); gl.useProgram(p); return u; },
  };
}

export function texture(gl, { w, h, layers = 0, internal = gl.RGBA8, format = gl.RGBA, type = gl.UNSIGNED_BYTE, data = null, filter = gl.LINEAR, wrap = gl.CLAMP_TO_EDGE, levels = 1 }) {
  const target = layers ? gl.TEXTURE_2D_ARRAY : gl.TEXTURE_2D;
  const t = gl.createTexture();
  gl.bindTexture(target, t);
  if (layers) gl.texStorage3D(target, levels, internal, w, h, layers); else gl.texStorage2D(target, levels, internal, w, h);
  if (data) gl.texSubImage2D(target, 0, 0, 0, w, h, format, type, data);
  gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, levels > 1 ? gl.LINEAR_MIPMAP_LINEAR : filter);
  gl.texParameteri(target, gl.TEXTURE_MAG_FILTER, filter);
  gl.texParameteri(target, gl.TEXTURE_WRAP_S, wrap);
  gl.texParameteri(target, gl.TEXTURE_WRAP_T, wrap);
  return { t, w, h, target };
}

export function target(gl, tex) {
  const fb = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex.t, 0);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return fb;
}

export function bind(gl, unit, tex, loc) {
  gl.activeTexture(gl.TEXTURE0 + unit);
  gl.bindTexture(tex.target, tex.t);
  if (loc) gl.uniform1i(loc, unit);
}

// One triangle that covers the whole target.
export const FULL = 'out vec2 vUv; void main(){ vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2); vUv=p; gl_Position=vec4(p*2.-1.,1.,1.); }';
export function fullscreen(gl) { gl.bindVertexArray(null); gl.drawArrays(gl.TRIANGLES, 0, 3); }

export function mesh(gl, { pos, nor, uv, tex, mat, idx }) {
  const vao = gl.createVertexArray(), n = pos.length / 3; const bufs = [];
  gl.bindVertexArray(vao);
  [[pos, 3], [nor, 3], [uv, 2], [tex, 2], [mat, 1]].forEach(([a, size], i) => {
    if (!a) return;
    const b = gl.createBuffer(); bufs.push(b);
    gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, a, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, size, gl.FLOAT, false, 0, 0);
  });
  const e = gl.createBuffer(); bufs.push(e);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, e);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, n > 65535 ? new Uint32Array(idx) : new Uint16Array(idx), gl.STATIC_DRAW);
  gl.bindVertexArray(null);
  const type = n > 65535 ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT;
  return {
    draw() { gl.bindVertexArray(vao); gl.drawElements(gl.TRIANGLES, idx.length, type, 0); },
    free() { bufs.forEach((b) => gl.deleteBuffer(b)); gl.deleteVertexArray(vao); },
  };
}
