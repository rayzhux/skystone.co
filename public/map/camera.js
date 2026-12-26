// The camera, and the small amount of vector arithmetic it needs. x is east, y is north, z is up; a landscape
// runs from -1 to 1 both ways. A view is { x, y, z, d, az, el, fov, sx, sy }: the point looked at, how far away
// the eye is, its bearing and height in degrees, the angle of view, and how far the picture is slid across the
// screen (in half-screens), which makes room for words without changing the perspective.

const RAD = Math.PI / 180;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unit = (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

export const mix = (a, b, t) => a + (b - a) * t;
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const smooth = (x) => { x = clamp(x); return x * x * x * (x * (6 * x - 15) + 10); };
export const mixView = (a, b, t) => { const o = {}; for (const k in a) o[k] = k === 'd' ? Math.exp(mix(Math.log(a.d), Math.log(b.d), t)) : mix(a[k], b[k], t); return o; };

export function direction(az, el) {
  return [Math.sin(az * RAD) * Math.cos(el * RAD), Math.cos(az * RAD) * Math.cos(el * RAD), Math.sin(el * RAD)];
}

export function camera(v, aspect) {
  const to = direction(v.az, -v.el), at = [v.x, v.y, v.z];
  const eye = [at[0] - to[0] * v.d, at[1] - to[1] * v.d, at[2] - to[2] * v.d];
  const right = unit([Math.cos(v.az * RAD), -Math.sin(v.az * RAD), 0]), up = cross(right, to);
  const f = 1 / Math.tan(v.fov * RAD / 2), near = 0.01, far = 60;
  // projection × view, column by column
  const rows = [
    [right, -dot(right, eye)].flat(), [up, -dot(up, eye)].flat(), [[-to[0], -to[1], -to[2]], dot(to, eye)].flat(),
  ];
  const m = new Float32Array(16);
  for (let c = 0; c < 4; c++) {
    const X = rows[0][c], Y = rows[1][c], Z = rows[2][c], W = c === 3 ? 1 : 0;
    m[c * 4] = (f / aspect) * X - v.sx * Z;
    m[c * 4 + 1] = f * Y - v.sy * Z;
    m[c * 4 + 2] = ((far + near) / (near - far)) * Z + ((2 * far * near) / (near - far)) * W;
    m[c * 4 + 3] = -Z;
  }
  return { matrix: m, eye, to, right, up, lens: [aspect / f, 1 / f, v.sx, v.sy] };
}

/** The direction in space behind a point on the screen, given in -1 to 1. */
export function ray(cam, nx, ny) {
  const a = (nx + cam.lens[2] * -1) * cam.lens[0], b = (ny + cam.lens[3] * -1) * cam.lens[1];
  return unit([0, 1, 2].map((i) => cam.to[i] + cam.right[i] * a + cam.up[i] * b));
}

/** Where a point in space falls on the screen, in -1 to 1; null when it is behind the eye. */
export function project(cam, p) {
  const m = cam.matrix, w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15];
  if (w <= 0) return null;
  return [(m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12]) / w, (m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13]) / w];
}
export { sub };
