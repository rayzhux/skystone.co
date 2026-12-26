// Thin WebGL2 helpers.

export function open(canvas) {
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, depth: true, stencil: false, powerPreference: 'high-performance' });
  if (!gl) return null;
  if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) return null;
  gl.getExtension('OES_texture_float_linear');
  return gl;
}

/** Starts compiling at once; the result is only looked at on first use, so the page never waits on a compiler. */
export function program(gl, name, vs, fs) {
  const p = gl.createProgram(), parallel = gl.getExtension('KHR_parallel_shader_compile');
  const add = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s); return s; };
  const v = add(gl.VERTEX_SHADER, vs), f = add(gl.FRAGMENT_SHADER, fs);
  gl.linkProgram(p);
  let at = null;
  return {
    done: () => !parallel || gl.getProgramParameter(p, parallel.COMPLETION_STATUS_KHR) !== false,
    use() {
      if (!at) {
        if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`${name}: ${gl.getShaderInfoLog(v) || ''}${gl.getShaderInfoLog(f) || ''}${gl.getProgramInfoLog(p) || ''}`);
        at = {};
        for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
          const u = gl.getActiveUniform(p, i), key = u.name.replace(/\[0\]$/, '');
          at[key] = { loc: gl.getUniformLocation(p, u.name), type: u.type, size: u.size };
        }
      }
      gl.useProgram(p);
    },
    /** Sets uniforms by name; names the shader does not use are ignored. */
    set(values) {
      for (const key in values) {
        const u = at[key], v = values[key];
        if (!u) continue;
        switch (u.type) {
          case gl.FLOAT: u.size > 1 ? gl.uniform1fv(u.loc, v) : gl.uniform1f(u.loc, v); break;
          case gl.FLOAT_VEC2: gl.uniform2fv(u.loc, v); break;
          case gl.FLOAT_VEC3: gl.uniform3fv(u.loc, v); break;
          case gl.FLOAT_VEC4: gl.uniform4fv(u.loc, v); break;
          case gl.FLOAT_MAT4: gl.uniformMatrix4fv(u.loc, false, v); break;
          default: gl.uniform1i(u.loc, v);
        }
      }
    },
  };
}

export function texture(gl, { size, w = size, h = size, internal, format, type, data = null, filter = gl.LINEAR, min = filter, wrap = gl.CLAMP_TO_EDGE }) {
  const t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, format, type, data);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, min);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
  return t;
}

/** A pair of half-float pictures that one pass can write together. */
export function sheet(gl, size, wrap) {
  const tex = [0, 1].map(() => texture(gl, { size, internal: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT, wrap }));
  const fbo = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  tex.forEach((t, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0));
  gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return { tex, fbo, size };
}

export function bind(gl, units) {
  units.forEach((t, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); });
}
