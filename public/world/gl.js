// Thin WebGL2 helpers: programs with typed uniform setters (compiled in parallel), buffers, 2D and 3D
// textures, and render targets with a readable depth buffer.

/** software: accept a browser that draws WebGL on the processor; far too slow to scroll, fine for stills */
export function createContext(canvas, { software = false } = {}) {
  const gl = canvas.getContext('webgl2', {
    antialias: false, alpha: false, depth: false, stencil: false, premultipliedAlpha: false, preserveDrawingBuffer: false,
    powerPreference: 'high-performance', failIfMajorPerformanceCaveat: !software,
  });
  if (!gl) return null;
  if (!software) { // some browsers fall back to the processor without saying so
    const info = gl.getExtension('WEBGL_debug_renderer_info'), name = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    if (/swiftshader|llvmpipe|softpipe|software|basic render/i.test(name)) return null;
  }
  gl.ext = {
    float: !!gl.getExtension('EXT_color_buffer_float'),
    half: !!gl.getExtension('EXT_color_buffer_half_float'),
    parallel: gl.getExtension('KHR_parallel_shader_compile'),
    aniso: gl.getExtension('EXT_texture_filter_anisotropic'),
  };
  gl.getExtension('OES_texture_float_linear');
  return gl;
}

const SAMPLERS = (gl) => new Set([gl.SAMPLER_2D, gl.SAMPLER_3D, gl.SAMPLER_2D_SHADOW, gl.INT_SAMPLER_2D, gl.UNSIGNED_INT_SAMPLER_2D]);

/** Start compiling. Nothing blocks until finish() reads the result, so many programs can build at once. */
export function startProgram(gl, vs, fs, name) {
  const p = gl.createProgram();
  const shaders = [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].map(([type, src]) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    gl.attachShader(p, s);
    return { s, src };
  });
  gl.linkProgram(p);
  return {
    name,
    get done() { return !gl.ext.parallel || gl.getProgramParameter(p, gl.ext.parallel.COMPLETION_STATUS_KHR); },
    finish() {
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
        const logs = shaders.map(({ s, src }) => {
          const log = gl.getShaderInfoLog(s);
          if (!log || !log.trim()) return '';
          const at = [...log.matchAll(/ERROR: \d+:(\d+)/g)].map((m) => +m[1]);
          const lines = src.split('\n');
          return log + at.slice(0, 4).map((n) => `${n}: ${lines[n - 1]}`).join('\n');
        }).join('\n');
        throw new Error(`[${name}] ${gl.getProgramInfoLog(p) || ''}\n${logs}`);
      }
      return wrapProgram(gl, p);
    },
  };
}

function wrapProgram(gl, p) {
  const samplers = SAMPLERS(gl);
  const uniforms = {};
  let unit = 0;
  const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) {
    const info = gl.getActiveUniform(p, i);
    const loc = gl.getUniformLocation(p, info.name);
    if (!loc) continue; // lives in a uniform block
    const u = { loc, type: info.type, size: info.size };
    if (samplers.has(info.type)) u.unit = unit++;
    uniforms[info.name.replace(/\[0\]$/, '')] = u;
  }
  const block = gl.getUniformBlockIndex(p, 'Frame');
  if (block !== gl.INVALID_INDEX) gl.uniformBlockBinding(p, block, 0);

  const prog = {
    program: p,
    use() { gl.useProgram(p); return prog; },
    set(name, v) {
      const u = uniforms[name];
      if (!u) return prog;
      const l = u.loc;
      switch (u.type) {
        case gl.FLOAT: if (u.size > 1) gl.uniform1fv(l, v); else gl.uniform1f(l, v); break;
        case gl.FLOAT_VEC2: gl.uniform2fv(l, v); break;
        case gl.FLOAT_VEC3: gl.uniform3fv(l, v); break;
        case gl.FLOAT_VEC4: gl.uniform4fv(l, v); break;
        case gl.INT: case gl.BOOL: gl.uniform1i(l, v); break;
        case gl.FLOAT_MAT3: gl.uniformMatrix3fv(l, false, v); break;
        case gl.FLOAT_MAT4: gl.uniformMatrix4fv(l, false, v); break;
        default:
          if (u.unit === undefined) break;
          gl.activeTexture(gl.TEXTURE0 + u.unit);
          gl.bindTexture(u.type === gl.SAMPLER_3D ? gl.TEXTURE_3D : gl.TEXTURE_2D, v);
          gl.uniform1i(l, u.unit);
      }
      return prog;
    },
    setAll(obj) { for (const k in obj) prog.set(k, obj[k]); return prog; },
  };
  return prog;
}

export function createBuffer(gl, data, target = gl.ARRAY_BUFFER, usage = gl.STATIC_DRAW) {
  const b = gl.createBuffer();
  gl.bindBuffer(target, b);
  gl.bufferData(target, data, usage);
  return b;
}

/** attribs: [{ buffer, loc, size, type?, normalized?, stride?, offset?, divisor? }] */
export function createVAO(gl, attribs, indexBuffer = null) {
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  for (const a of attribs) {
    gl.bindBuffer(gl.ARRAY_BUFFER, a.buffer);
    gl.enableVertexAttribArray(a.loc);
    gl.vertexAttribPointer(a.loc, a.size, a.type || gl.FLOAT, !!a.normalized, a.stride || 0, a.offset || 0);
    if (a.divisor) gl.vertexAttribDivisor(a.loc, a.divisor);
  }
  if (indexBuffer) gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuffer);
  gl.bindVertexArray(null);
  return vao;
}

export function createTexture(gl, { width, height, internal = gl.RGBA8, format = gl.RGBA, type = gl.UNSIGNED_BYTE, data = null, filter, wrap, mipmaps = false, aniso = 0 }) {
  const t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  if (data && data.nodeName) gl.texImage2D(gl.TEXTURE_2D, 0, internal, format, type, data);
  else gl.texImage2D(gl.TEXTURE_2D, 0, internal, width, height, 0, format, type, data);
  const f = filter ?? gl.LINEAR;
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mipmaps ? gl.LINEAR_MIPMAP_LINEAR : f);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, f);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap ?? gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap ?? gl.CLAMP_TO_EDGE);
  if (mipmaps) gl.generateMipmap(gl.TEXTURE_2D);
  if (aniso && gl.ext.aniso) gl.texParameterf(gl.TEXTURE_2D, gl.ext.aniso.TEXTURE_MAX_ANISOTROPY_EXT, aniso);
  return t;
}

export const hdrFormat = (gl) => (gl.ext.float || gl.ext.half
  ? { internal: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT }
  : { internal: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE });

/** A render target: colour textures, plus an optional depth texture that shaders can read. */
export function createTarget(gl, width, height, { colors = [hdrFormat(gl)], depth = false, compare = false, filter } = {}) {
  const fb = gl.createFramebuffer();
  const tex = colors.map((c) => createTexture(gl, { width, height, ...c, filter: c.filter ?? filter }));
  let depthTex = null;
  if (depth) {
    depthTex = createTexture(gl, {
      width, height, internal: gl.DEPTH_COMPONENT24, format: gl.DEPTH_COMPONENT, type: gl.UNSIGNED_INT,
      filter: compare ? gl.LINEAR : gl.NEAREST,
    });
    if (compare) {
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
    }
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  tex.forEach((t, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0));
  if (depthTex) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depthTex, 0);
  gl.drawBuffers(tex.length ? tex.map((_, i) => gl.COLOR_ATTACHMENT0 + i) : [gl.NONE]);
  if (!tex.length) gl.readBuffer(gl.NONE);
  const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return {
    fb, tex: tex[0], texs: tex, depth: depthTex, width, height, ok,
    dispose() { tex.forEach((t) => gl.deleteTexture(t)); if (depthTex) gl.deleteTexture(depthTex); gl.deleteFramebuffer(fb); },
  };
}

/** A multisampled colour and depth target; resolve() blits it into a normal one. Takes as many samples as both formats allow. */
export function createMultisample(gl, width, height, samples, internal) {
  for (const fmt of [internal, gl.DEPTH_COMPONENT24]) {
    const most = gl.getInternalformatParameter(gl.RENDERBUFFER, fmt, gl.SAMPLES); // largest first
    if (most) samples = Math.min(samples, most[0] || 0);
  }
  const fb = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  const rb = [[internal, gl.COLOR_ATTACHMENT0], [gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT]].map(([fmt, at]) => {
    const r = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, r);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, fmt, width, height);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, at, gl.RENDERBUFFER, r);
    return r;
  });
  const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return {
    fb, width, height, ok,
    resolve(target) {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, fb);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, target.fb);
      gl.blitFramebuffer(0, 0, width, height, 0, 0, width, height, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      gl.blitFramebuffer(0, 0, width, height, 0, 0, width, height, gl.DEPTH_BUFFER_BIT, gl.NEAREST);
      gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT]);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    },
    dispose() { rb.forEach((r) => gl.deleteRenderbuffer(r)); gl.deleteFramebuffer(fb); },
  };
}

export const FULLSCREEN_VS = `#version 300 es
out vec2 vUv;
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 1.0, 1.0);
}`;
