// The air: the sky itself, volumetric haze that the stone casts real shadows through, and the cloud decks.
// Haze and cloud are ray-marched at a quarter of the resolution, then laid back over the picture along its edges.
import { startProgram, createTarget, hdrFormat, FULLSCREEN_VS } from './gl.js';
import { FRAME, COMMON, SKY, SHADOW } from './glsl.js';

const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler3D;
`;
const RAY = `
vec3 rayAt(vec2 uv) {
  vec4 a = uInvVP * vec4(uv * 2.0 - 1.0, 1.0, 1.0);
  return normalize(a.xyz / a.w - uCam.xyz);
}
`;

const SKY_FS = HEAD + FRAME + COMMON + SKY + RAY + `
in vec2 vUv;
uniform sampler3D uNoise;
uniform float uDisc;
out vec4 o;
vec3 hash33(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
void main() {
  vec3 d = rayAt(vUv);
  vec3 c = sky(d);
  float ang = 2.0 * asin(min(length(d - uSun.xyz) * 0.5, 1.0));
  if (d.y > 0.0) {
    // high, thin cloud: long streaks that only show where the light is
    vec2 q = d.xz / (d.y + 0.11);
    float wisp = texture(uNoise, vec3(q * vec2(0.05, 0.16) + uCam.w * 0.0006, 0.37)).b * 0.65 + texture(uNoise, vec3(q * vec2(0.13, 0.47), 0.71)).b * 0.35;
    wisp = smoothstep(0.47, 0.74, wisp) * smoothstep(0.0, 0.05, d.y) * smoothstep(0.75, 0.1, d.y);
    float near = pow(max(dot(d, uSun.xyz), 0.0), 26.0);
    c += wisp * (uGlow.rgb * (0.004 + 0.8 * near) * (uGlow.w + 0.1) + uMid.rgb * 0.45);
    // stars
    if (uZenith.w > 0.0) {
      vec3 s = d * 150.0, id = floor(s), h = hash33(id), f = fract(s) - 0.5 - (h - 0.5) * 0.6;
      float m = step(0.972, h.x) * smoothstep(0.16, 0.0, length(f)) * (0.25 + 2.2 * pow(h.y, 6.0));
      m *= 0.75 + 0.25 * sin(uCam.w * (1.0 + 3.0 * h.z) + h.x * 90.0);
      c += vec3(0.86, 0.9, 1.0) * m * uZenith.w * smoothstep(0.03, 0.4, d.y);
    }
  }
  // by day the crystals in the air do what ice does: they bend the light into a ring, warm along its inner edge
  if (uSunCol.w > 0.0) {
    float x = ang - uDiscCol.w, edge = 0.006 + 1.2 * uRes.w * uDisc, k = uSunCol.w * smoothstep(0.0, 0.16, d.y);
    c *= 1.0 - 0.08 * k * (1.0 - smoothstep(-0.03, 0.0, x)) * smoothstep(0.2, 1.0, ang / uDiscCol.w);
    c *= mix(vec3(1.0), vec3(1.0, 0.92, 0.77), sat(k) * exp(-sq(x / (0.008 + edge))));
    c += k * uSunCol.rgb * smoothstep(-edge, edge, x) * (0.30 * exp(-x * 45.0) + 0.09 * exp(-x * 12.0));
  }
  // the sun: a clean disc, a touch darker at the limb
  float px = 1.2 * uRes.w * uDisc, r = uSun.w;
  float disc = 1.0 - smoothstep(r - px, r + px, ang);
  c = mix(c, uDiscCol.rgb * (0.8 + 0.2 * sqrt(max(1.0 - sq(ang / max(r, 1e-4)), 0.0))), disc);
  o = vec4(c, 1.0);
}`;

const MARCH_FS = HEAD + FRAME + COMMON + SKY + SHADOW + RAY + `
in vec2 vUv;
uniform highp sampler2D uDepth;
uniform sampler3D uNoise;
uniform vec2 uLow;
layout(location = 0) out vec4 oA;
layout(location = 1) out vec4 oZ;

// a 4x4 ordered pattern: the 4x4 filter that follows sees every value once, so it leaves no trace
float bayer2(ivec2 p) { p &= 1; return float((p.x ^ p.y) * 2 + p.y) * 0.25; }
float order4(ivec2 p) { return bayer2(p >> 1) * 0.25 + bayer2(p) + 0.03125; }
float hg(float c, float g) { float g2 = g * g; return (1.0 - g2) / pow(1.0 + g2 - 2.0 * g * c, 1.5) * 0.0796; }
// as bright as c, in the colour of the skylight
vec3 cool(vec3 c) { return uCloudAmb.rgb * (dot(c, vec3(0.3, 0.55, 0.15)) / max(dot(uCloudAmb.rgb, vec3(0.3, 0.55, 0.15)), 1e-4)); }

float deck(vec3 p, vec4 D, float lod) {
  float h = (p.y - D.x) / (D.y - D.x);
  if (h <= 0.0 || h >= 1.0) return 0.0;
  vec3 q = p + vec3(uExtra.x + D.w, 0.0, uExtra.y - D.w);
  float big = textureLod(uNoise, q * vec3(0.0115, 0.013, 0.0115), lod).r * 0.62 + textureLod(uNoise, q.zyx * 0.0047 + 0.31, lod).r * 0.38;
  float swell = smoothstep(0.42, 0.78, big);
  float d = 0.16 + 0.84 * swell - h;
  if (d <= 0.0) return 0.0;
  float det = textureLod(uNoise, q * vec3(0.043, 0.05, 0.043) + 0.17, lod).g;
  float fine = textureLod(uNoise, q * 0.13 + vec3(uCam.w * 0.004, 0.0, 0.0), lod).g;
  d -= ((1.0 - det) * 0.36 + (1.0 - fine) * 0.12) * smoothstep(0.55, 0.0, d);
  d = min(d, (h - 0.42 * swell - 0.2 * sq(1.0 - det) - 0.06 * fine) * 2.0); // and it hangs in folds underneath
  return clamp(d * uCloud.w, 0.0, 1.0) * D.z;
}

vec4 clouds(vec3 ro, vec3 rd, vec4 D, float tMax, float jit, float fade) {
  if (D.z <= 0.0) return vec4(0.0, 0.0, 0.0, 1.0);
  float a = (D.x - ro.y) / rd.y, b = (D.y - ro.y) / rd.y;
  float t0 = max(min(a, b), 0.0), t1 = min(max(a, b), min(tMax, 330.0));
  if (abs(rd.y) < 1e-4) { t0 = 0.0; t1 = (ro.y > D.x && ro.y < D.y) ? min(tMax, 330.0) : -1.0; }
  if (t1 <= t0) return vec4(0.0, 0.0, 0.0, 1.0);
  float cs = dot(rd, uSun.xyz), T = 1.0, t = t0;
  vec3 S = vec3(0.0);
  float ph0 = mix(hg(cs, 0.82), hg(cs, -0.1), 0.08), ph1 = hg(cs, 0.5), ph2 = 0.0796;
  float first = -1.0;
  t += jit * (0.22 + 0.011 * t);
  for (int i = 0; i < DECK_STEPS; i++) {
    if (t > t1 || T < 0.015) break;
    float dt = 0.22 + 0.011 * t;
    vec3 p = ro + rd * t;
    float lod = clamp(log2(1.0 + t * 0.018), 0.0, 4.0);
    float d = deck(p, D, lod);
    if (d > 0.002) {
      if (first < 0.0) first = t;
      float tau = (deck(p + uSun.xyz * 0.55, D, lod) * 0.8 + deck(p + uSun.xyz * 1.7, D, lod) * 1.5 + deck(p + uSun.xyz * 4.2, D, lod + 1.0) * 3.0 + deck(p + uSun.xyz * 9.0, D, lod + 1.0) * 5.0) * 1.15;
      float h = sat((p.y - D.x) / (D.y - D.x));
      // light that came straight through keeps the sun's colour; light that bounced about takes the sky's
      float near = exp(-tau) * ph0 + 0.26 * exp(-tau * 0.42) * ph1, far = 0.07 * exp(-tau * 0.16) * ph2;
      vec3 L = (uCloud.rgb * near + cool(uCloud.rgb) * far) * mix(1.0, 1.0 - exp(-d * 5.0 - tau * 1.4), 0.55) * 12.566 * (0.25 + 0.75 * shadow1(p));
      L += uCloudAmb.rgb * mix(0.34 + 0.66 * h * h, 0.8 + 0.2 * h, white());
      // the stone lights a cloud from inside as it goes through
      vec3 cv = uCore.xyz - p;
      L += uCoreCol.rgb * uCore.w * 1.1 / (sq(dot(cv, cv) * 0.06) + 1.0);
      float vis = exp(-sq(t / uCloudAmb.w));
      L = mix(sky(normalize(vec3(rd.x, max(rd.y, 0.004), rd.z))), L, vis);
      // from inside there is no outline to see, only vapour of uneven thickness going by
      float close = exp(-t * 0.16);
      if (close > 0.04) {
        float v = smoothstep(0.34, 0.68, textureLod(uNoise, (p + vec3(uExtra.x, 0.0, uExtra.y)) * vec3(0.12, 0.045, 0.12) + D.w, 0.0).b);
        L *= mix(1.0, 0.4 + 1.4 * v, close);
        d *= mix(1.0, 0.03 + 0.45 * v * v, close);
      }
      float k = 1.0 - exp(-d * 1.55 * dt);
      S += T * k * L;
      T *= 1.0 - k;
      t += dt;
    } else t += dt * 1.5;
  }
  T = mix(T, 1.0, smoothstep(0.0, 1.0, 1.0 - fade));
  return vec4(S * fade, T);
}

void main() {
  ivec2 px = ivec2(gl_FragCoord.xy);
  vec2 uv = gl_FragCoord.xy / uLow;
  ivec2 full = clamp(ivec2(uv * uRes.xy), ivec2(0), ivec2(uRes.xy) - 1);
  float z = texelFetch(uDepth, full, 0).r;
  vec3 rd = rayAt(uv);
  vec4 q = uInvVP * vec4(uv * 2.0 - 1.0, z * 2.0 - 1.0, 1.0);
  float dist = z >= 0.999999 ? 900.0 : length(q.xyz / q.w - uCam.xyz);
  float jit = order4(px);
  vec3 S = vec3(0.0);
  float T = 1.0, cs = dot(rd, uSun.xyz);

  // haze: near air, where the stone's shadow falls
  if (uHaze.x > 0.0) {
    float end = min(dist, 46.0);
    vec3 lit = (uSunCol.rgb * hg(cs, uHaze.w) * 0.85 + cool(uSunCol.rgb) * 0.0796 * 0.35) * 0.06;
    for (int i = 0; i < HAZE_STEPS; i++) {
      float u0 = (float(i) + jit) / float(HAZE_STEPS);
      float t = end * u0 * mix(0.55, 1.0, u0), dt = end * mix(0.55, 1.45, u0) / float(HAZE_STEPS);
      vec3 p = uCam.xyz + rd * t;
      float n = textureLod(uNoise, p * 0.021 + vec3(uExtra.x, 0.0, uExtra.y) * 0.02, 0.0).b;
      float d = uHaze.x * exp(-max(p.y - uHaze.y, 0.0) * uHaze.z) * (0.25 + 1.5 * n);
      vec3 v = uCore.xyz - p;
      vec3 L = lit * shadow1(p) + uCloudAmb.rgb * 0.5 + uCoreCol.rgb * uCore.w * 0.16 / (dot(v, v) / sq(uCoreCol.w) + 0.18);
      float k = 1.0 - exp(-d * dt);
      S += T * k * L;
      T *= 1.0 - k;
    }
  }
  // the scan of the lattice: a sheet of light
  if (uExtra.w > -900.0) {
    float t = (uExtra.w - uCam.y) / rd.y;
    if (t > 0.0 && t < dist) {
      vec2 q = abs(uCam.xz + rd.xz * t - uStone.xz);
      float in1 = smoothstep(7.2, 5.6, max(q.x, q.y)), rim = exp(-abs(max(q.x, q.y) - 6.0) * 5.0);
      S += T * uCoreCol.rgb * (0.018 * in1 + 0.05 * rim) / (abs(rd.y) + 0.12);
    }
  }
  vec4 a = clouds(uCam.xyz, rd, uDeckA, dist, jit, 1.0), b = clouds(uCam.xyz, rd, uDeckB, dist, jit, 1.0);
  if (uCam.y > uDeckB.x) { vec4 s = a; a = b; b = s; }
  S += T * a.rgb; T *= a.a;
  S += T * b.rgb; T *= b.a;
  oA = vec4(S, T);
  oZ = vec4(min(dist, 900.0), 0.0, 0.0, 1.0);
}`;

const SMOOTH_FS = HEAD + `
in vec2 vUv;
uniform sampler2D uTex, uZ;
layout(location = 0) out vec4 o;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy), hi = textureSize(uTex, 0) - 1;
  float z = texelFetch(uZ, p, 0).r, w = 0.0;
  vec4 s = vec4(0.0);
  for (int y = -2; y <= 1; y++) for (int x = -2; x <= 1; x++) {
    ivec2 q = clamp(p + ivec2(x, y), ivec2(0), hi);
    float k = exp(-abs(texelFetch(uZ, q, 0).r - z) / (z * 0.06 + 0.05));
    s += texelFetch(uTex, q, 0) * k; w += k;
  }
  o = s / w;
}`;

const LAY_FS = HEAD + FRAME + COMMON + `
in vec2 vUv;
uniform sampler2D uScene, uAir, uZ;
uniform highp sampler2D uDepth;
out vec4 o;
void main() {
  vec3 c = texelFetch(uScene, ivec2(gl_FragCoord.xy), 0).rgb;
  float z = texelFetch(uDepth, ivec2(gl_FragCoord.xy), 0).r;
  vec4 q = uInvVP * vec4(vUv * 2.0 - 1.0, z * 2.0 - 1.0, 1.0);
  float dist = z >= 0.999999 ? 900.0 : length(q.xyz / q.w - uCam.xyz);
  vec2 lo = vec2(textureSize(uAir, 0)), p = vUv * lo - 0.5, f = fract(p);
  ivec2 b = ivec2(floor(p)), hi = ivec2(lo) - 1;
  // something thinner than one of those four and nothing else near its depth: it stands in clear air
  float w = 1e-5;
  vec4 s = vec4(0.0, 0.0, 0.0, w);
  for (int i = 0; i < 4; i++) {
    ivec2 k = ivec2(i & 1, i >> 1), at = clamp(b + k, ivec2(0), hi);
    float bw = (k.x == 1 ? f.x : 1.0 - f.x) * (k.y == 1 ? f.y : 1.0 - f.y);
    float dz = abs(texelFetch(uZ, at, 0).r - dist) / (dist * 0.05 + 0.05);
    float g = (bw + 1e-3) / (1.0 + dz * dz * 40.0);
    s += texelFetch(uAir, at, 0) * g; w += g;
  }
  s /= w;
  // depth rides along in alpha for the lens; where there is only sky, so does how much of it the clouds let through
  // (and nothing that is not a number goes any further: the bloom would spread it over the whole frame)
  o = vec4(clamp(c * s.a + s.rgb, 0.0, 500.0), dist > 899.0 ? 400.0 + 500.0 * clamp(s.a, 0.0, 1.0) : dist);
}`;

export function startAtmosphere(gl, { deckSteps = 44, hazeSteps = 18 } = {}) {
  const tune = `#define DECK_STEPS ${deckSteps}\n#define HAZE_STEPS ${hazeSteps}\n`;
  return {
    sky: startProgram(gl, FULLSCREEN_VS, SKY_FS, 'sky'),
    march: startProgram(gl, FULLSCREEN_VS, MARCH_FS.replace(HEAD, HEAD + tune), 'air'),
    smooth: startProgram(gl, FULLSCREEN_VS, SMOOTH_FS, 'air-smooth'),
    lay: startProgram(gl, FULLSCREEN_VS, LAY_FS, 'air-lay'),
  };
}

export function createAir(gl, w, h, div) {
  const lw = Math.max(2, Math.ceil(w / div)), lh = Math.max(2, Math.ceil(h / div));
  const f = hdrFormat(gl);
  const raw = createTarget(gl, lw, lh, { colors: [f, f], filter: gl.NEAREST });
  const soft = createTarget(gl, lw, lh, { filter: gl.NEAREST });
  return { raw, soft, width: lw, height: lh, dispose() { raw.dispose(); soft.dispose(); } };
}
