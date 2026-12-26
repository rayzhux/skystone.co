// Thin WebGL2 helpers: programs with typed uniform setters, textures and render targets. No libraries.

export function createContext(canvas) {
  const gl = canvas.getContext('webgl2', {
    antialias: false, alpha: false, depth: false, stencil: false, premultipliedAlpha: false,
    preserveDrawingBuffer: false, powerPreference: 'high-performance',
  });
  if (!gl) return null;
  gl.ext = {
    float: !!gl.getExtension('EXT_color_buffer_float'),
    half: !!gl.getExtension('EXT_color_buffer_half_float'),
    floatLinear: !!gl.getExtension('OES_texture_float_linear'),
    parallel: gl.getExtension('KHR_parallel_shader_compile'),
  };
  return gl.ext.float || gl.ext.half ? gl : null;
}

function shader(gl, type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  return s;
}

/**
 * Hand a program to the driver without waiting for it. `ready()` says whether it has been compiled yet, where the
 * browser can tell; `finish()` returns the usable program, and waits if it has to.
 */
export function startProgram(gl, vs, fs, name = 'program') {
  const p = gl.createProgram();
  const v = shader(gl, gl.VERTEX_SHADER, vs), f = shader(gl, gl.FRAGMENT_SHADER, fs);
  gl.attachShader(p, v);
  gl.attachShader(p, f);
  gl.linkProgram(p);
  let done = null;
  return {
    ready: () => !!done || !gl.ext.parallel || gl.getProgramParameter(p, gl.ext.parallel.COMPLETION_STATUS_KHR),
    finish() {
      if (done) return done;
      if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) {
        const log = [v, f].map((s) => gl.getShaderInfoLog(s)).join('\n') + gl.getProgramInfoLog(p);
        throw new Error(`[${name}] ${log}`);
      }
      gl.deleteShader(v);
      gl.deleteShader(f);
      return (done = wrap(gl, p));
    },
  };
}
export const createProgram = (gl, vs, fs, name) => startProgram(gl, vs, fs, name).finish();

function wrap(gl, p) {
  const uniforms = {};
  const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) || 0;
  let unit = 0;
  for (let i = 0; i < n; i++) {
    const info = gl.getActiveUniform(p, i);
    const u = { loc: gl.getUniformLocation(p, info.name), type: info.type, size: info.size };
    if (info.type === gl.SAMPLER_2D || info.type === gl.SAMPLER_2D_ARRAY) u.unit = unit++;
    uniforms[info.name.replace(/\[0\]$/, '')] = u;
  }
  const prog = {
    program: p,
    use() { gl.useProgram(p); return prog; },
    set(name, v) {
      const u = uniforms[name];
      if (!u) return prog;
      const l = u.loc;
      switch (u.type) {
        case gl.FLOAT: u.size > 1 ? gl.uniform1fv(l, v) : gl.uniform1f(l, v); break;
        case gl.FLOAT_VEC2: gl.uniform2fv(l, v); break;
        case gl.FLOAT_VEC3: gl.uniform3fv(l, v); break;
        case gl.FLOAT_VEC4: gl.uniform4fv(l, v); break;
        case gl.INT: case gl.BOOL: u.size > 1 ? gl.uniform1iv(l, v) : gl.uniform1i(l, v); break;
        case gl.FLOAT_MAT3: gl.uniformMatrix3fv(l, false, v); break;
        case gl.SAMPLER_2D: case gl.SAMPLER_2D_ARRAY:
          gl.activeTexture(gl.TEXTURE0 + u.unit);
          gl.bindTexture(u.type === gl.SAMPLER_2D_ARRAY ? gl.TEXTURE_2D_ARRAY : gl.TEXTURE_2D, v);
          gl.uniform1i(l, u.unit);
          break;
        default:
      }
      return prog;
    },
    setAll(obj) { for (const k in obj) prog.set(k, obj[k]); return prog; },
  };
  return prog;
}

export function createTexture(gl, { width, height, internalFormat, format, type, data = null, filter = gl.LINEAR, wrap: w = gl.CLAMP_TO_EDGE }) {
  const t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.texImage2D(gl.TEXTURE_2D, 0, internalFormat, width, height, 0, format, type, data);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, w);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, w);
  return t;
}

/** A texture that can be drawn into. `kind` is 'byte', 'half' or 'float'. */
export function createTarget(gl, width, height, kind = 'half', filter = gl.LINEAR) {
  const [internalFormat, type] = { byte: [gl.RGBA8, gl.UNSIGNED_BYTE], half: [gl.RGBA16F, gl.HALF_FLOAT], float: [gl.RGBA32F, gl.FLOAT] }[kind];
  const tex = createTexture(gl, { width, height, internalFormat, format: gl.RGBA, type, filter });
  const fb = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return { fb, tex, width, height };
}
export function deleteTarget(gl, t) {
  if (!t) return;
  gl.deleteFramebuffer(t.fb);
  gl.deleteTexture(t.tex);
}

/** Two targets that take turns, for anything that is computed from its own last state. */
export function createPair(gl, width, height, kind, filter) {
  let a = createTarget(gl, width, height, kind, filter), b = createTarget(gl, width, height, kind, filter);
  return {
    width, height,
    get read() { return a; },
    get write() { return b; },
    swap() { [a, b] = [b, a]; },
    clear() {
      gl.clearColor(0, 0, 0, 0);
      for (const t of [a, b]) { gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb); gl.clear(gl.COLOR_BUFFER_BIT); }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    },
    free() { deleteTarget(gl, a); deleteTarget(gl, b); },
  };
}

// one triangle that covers the screen, with no buffers behind it
export const FULLSCREEN_VS = `#version 300 es
out vec2 vUv;
void main(){
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  vUv = p;
  gl_Position = vec4(p * 2. - 1., 0., 1.);
}`;
