// Light tracer for the rooms of skystone.co.
//
// For every lightmap texel it follows light backwards through the room and returns three kinds of
// indirect light, all as RGB, all for a light of unit strength so the page can tint and scale them:
//   up      light from the sky above the horizon (radiance falls from horizon to zenith)
//   down    light from the sunlit ground below the horizon
//   sun k   sunlight that has bounced at least once, for each of K sun directions
// Direct sunlight is left out on purpose: the page works that out per pixel, so shadows stay sharp.
//
//   g++ -O3 -march=native -ffast-math -fopenmp trace.cpp -o trace
//   ./trace scene.bin out.bin <paths per texel> <max bounces>
//
// scene.bin  int32 nTri, nTexel, nSun
//            nTri   x float[13]  three corners, albedo RGB, one-sided flag
//            nTexel x float[6]   position, normal
//            nSun   x float[3]   unit vectors towards the sun
// out.bin    nTexel x (2 + nSun) x float[3]
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <vector>
#include <atomic>
#include <omp.h>

struct V { float x, y, z; };
static inline V operator+(V a, V b) { return {a.x + b.x, a.y + b.y, a.z + b.z}; }
static inline V operator-(V a, V b) { return {a.x - b.x, a.y - b.y, a.z - b.z}; }
static inline V operator*(V a, float s) { return {a.x * s, a.y * s, a.z * s}; }
static inline V operator*(V a, V b) { return {a.x * b.x, a.y * b.y, a.z * b.z}; }
static inline float dot(V a, V b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
static inline V cross(V a, V b) { return {a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x}; }
static inline V norm(V a) { return a * (1.f / std::sqrt(dot(a, a))); }

struct Tri { V a, e1, e2, n, rho; };
struct Node { float lo[3], hi[3]; int32_t left, count; };  // count > 0: leaf, left = first triangle

static std::vector<Tri> tris;
static std::vector<Node> nodes;

struct Box {
  float lo[3] = {1e30f, 1e30f, 1e30f}, hi[3] = {-1e30f, -1e30f, -1e30f};
  void add(const V& p) { const float q[3] = {p.x, p.y, p.z}; for (int i = 0; i < 3; i++) { lo[i] = std::min(lo[i], q[i]); hi[i] = std::max(hi[i], q[i]); } }
  void add(const Box& b) { for (int i = 0; i < 3; i++) { lo[i] = std::min(lo[i], b.lo[i]); hi[i] = std::max(hi[i], b.hi[i]); } }
  float area() const { float d[3]; for (int i = 0; i < 3; i++) d[i] = std::max(0.f, hi[i] - lo[i]); return d[0] * d[1] + d[1] * d[2] + d[2] * d[0]; }
};

static void build(std::vector<int>& order, std::vector<Box>& bb, std::vector<V>& ce, int node, int first, int count) {
  Box b, cb;
  for (int i = first; i < first + count; i++) { b.add(bb[order[i]]); cb.add(ce[order[i]]); }
  for (int k = 0; k < 3; k++) { nodes[node].lo[k] = b.lo[k]; nodes[node].hi[k] = b.hi[k]; }
  nodes[node].left = first; nodes[node].count = count;
  if (count <= 2) return;
  int axis = 0; float ext = -1;
  for (int k = 0; k < 3; k++) if (cb.hi[k] - cb.lo[k] > ext) { ext = cb.hi[k] - cb.lo[k]; axis = k; }
  if (ext <= 1e-6f) return;
  const int B = 24; float best = 1e30f; int bestAxis = -1, bestBin = 0;
  for (int k = 0; k < 3; k++) {
    float e = cb.hi[k] - cb.lo[k]; if (e <= 1e-6f) continue;
    Box bins[B]; int n[B] = {0};
    for (int i = first; i < first + count; i++) {
      const V& c = ce[order[i]]; float q = k == 0 ? c.x : k == 1 ? c.y : c.z;
      int j = std::min(B - 1, int(B * (q - cb.lo[k]) / e)); n[j]++; bins[j].add(bb[order[i]]);
    }
    Box l[B], r[B]; int ln[B], rn[B]; Box acc; int m = 0;
    for (int j = 0; j < B; j++) { acc.add(bins[j]); m += n[j]; l[j] = acc; ln[j] = m; }
    acc = Box(); m = 0;
    for (int j = B - 1; j >= 0; j--) { acc.add(bins[j]); m += n[j]; r[j] = acc; rn[j] = m; }
    for (int j = 0; j < B - 1; j++) {
      if (!ln[j] || !rn[j + 1]) continue;
      float c = l[j].area() * ln[j] + r[j + 1].area() * rn[j + 1];
      if (c < best) { best = c; bestAxis = k; bestBin = j; }
    }
  }
  if (bestAxis < 0 || best >= b.area() * count) { if (count <= 4) return; if (bestAxis < 0) return; }
  float e = cb.hi[bestAxis] - cb.lo[bestAxis], lo = cb.lo[bestAxis];
  auto mid = std::partition(order.begin() + first, order.begin() + first + count, [&](int t) {
    const V& c = ce[t]; float q = bestAxis == 0 ? c.x : bestAxis == 1 ? c.y : c.z;
    return std::min(B - 1, int(B * (q - lo) / e)) <= bestBin; });
  int nl = int(mid - order.begin()) - first; if (nl == 0 || nl == count) return;
  int L = int(nodes.size()); nodes.push_back({}); nodes.push_back({});
  nodes[node].left = L; nodes[node].count = 0;
  build(order, bb, ce, L, first, nl); build(order, bb, ce, L + 1, first + nl, count - nl);
}

struct Ray { V o, d, inv; };
static inline Ray ray(V o, V d) { auto s = [](float v) { return std::fabs(v) < 1e-12f ? (v < 0 ? -1e12f : 1e12f) : 1.f / v; }; return {o, d, {s(d.x), s(d.y), s(d.z)}}; }
static inline float enter(const Node& n, const Ray& r, float tmax) {
  float x0 = (n.lo[0] - r.o.x) * r.inv.x, x1 = (n.hi[0] - r.o.x) * r.inv.x;
  float y0 = (n.lo[1] - r.o.y) * r.inv.y, y1 = (n.hi[1] - r.o.y) * r.inv.y;
  float z0 = (n.lo[2] - r.o.z) * r.inv.z, z1 = (n.hi[2] - r.o.z) * r.inv.z;
  float a = std::max(std::max(std::min(x0, x1), std::min(y0, y1)), std::max(std::min(z0, z1), 0.f));
  float b = std::min(std::min(std::max(x0, x1), std::max(y0, y1)), std::min(std::max(z0, z1), tmax));
  return a <= b * 1.0000004f ? a : 1e30f;
}
static inline bool hitTri(const Tri& t, const Ray& r, float& tmax) {
  V p = cross(r.d, t.e2); float det = dot(t.e1, p); if (std::fabs(det) < 1e-12f) return false;
  float inv = 1.f / det; V s = r.o - t.a; float u = dot(s, p) * inv; if (u < -1e-6f || u > 1.000001f) return false;
  V q = cross(s, t.e1); float v = dot(r.d, q) * inv; if (v < -1e-6f || u + v > 1.000001f) return false;
  float d = dot(t.e2, q) * inv; if (d <= 1e-4f || d >= tmax) return false; tmax = d; return true;
}
static int trace(const Ray& r, float& t) {
  int stack[64], sp = 0, n = 0, hit = -1; t = 1e30f;
  if (enter(nodes[0], r, t) > 1e29f) return -1;
  for (;;) {
    const Node& nd = nodes[n];
    if (nd.count > 0) { for (int i = 0; i < nd.count; i++) if (hitTri(tris[nd.left + i], r, t)) hit = nd.left + i; }
    else {
      int a = nd.left, b = a + 1; float ta = enter(nodes[a], r, t), tb = enter(nodes[b], r, t);
      if (ta > tb) { std::swap(a, b); std::swap(ta, tb); }
      if (ta < 1e29f) { if (tb < 1e29f) stack[sp++] = b; n = a; continue; }
    }
    if (!sp) return hit; n = stack[--sp];
  }
}
static bool blocked(const Ray& r) {
  int stack[64], sp = 0, n = 0; float t = 1e30f;
  if (enter(nodes[0], r, t) > 1e29f) return false;
  for (;;) {
    const Node& nd = nodes[n];
    if (nd.count > 0) { for (int i = 0; i < nd.count; i++) { float q = 1e30f; if (hitTri(tris[nd.left + i], r, q)) return true; } }
    else {
      bool a = enter(nodes[nd.left], r, t) < 1e29f, b = enter(nodes[nd.left + 1], r, t) < 1e29f;
      if (a) { if (b) stack[sp++] = nd.left + 1; n = nd.left; continue; }
      if (b) { n = nd.left + 1; continue; }
    }
    if (!sp) return false; n = stack[--sp];
  }
}

struct Rng { uint64_t s; uint32_t next() { s = s * 6364136223846793005ull + 1442695040888963407ull; uint32_t x = uint32_t(((s >> 18u) ^ s) >> 27u); uint32_t r = uint32_t(s >> 59u); return (x >> r) | (x << ((32 - r) & 31)); } float f() { return (next() >> 8) * (1.f / 16777216.f); } };
static inline V around(V n, float u, float v) {  // cosine-weighted direction about n
  float r = std::sqrt(u), ph = 6.2831853f * v, x = r * std::cos(ph), y = r * std::sin(ph), z = std::sqrt(std::max(0.f, 1 - u));
  float sg = n.z >= 0 ? 1.f : -1.f, a = -1.f / (sg + n.z), b = n.x * n.y * a;
  V t = {1 + sg * n.x * n.x * a, sg * b, -sg * n.x}, w = {b, sg + n.y * n.y * a, -n.y};
  return norm(t * x + w * y + n * z);
}
// Sky radiance: brighter towards the horizon, scaled so an open, level surface receives exactly 1.
static inline float sky(float y) { return 1.42f - 0.63f * y; }

int main(int argc, char** argv) {
  if (argc < 5) { fprintf(stderr, "usage: trace scene.bin out.bin paths bounces\n"); return 1; }
  FILE* f = fopen(argv[1], "rb"); if (!f) { perror("scene"); return 1; }
  int32_t head[3]; if (fread(head, 4, 3, f) != 3) return 1;
  int nTri = head[0], nTex = head[1], nSun = head[2], paths = atoi(argv[3]), bounces = atoi(argv[4]);
  std::vector<float> T(size_t(nTri) * 13), S(size_t(nTex) * 6), D(size_t(nSun) * 3);
  if (fread(T.data(), 4, T.size(), f) != T.size() || fread(S.data(), 4, S.size(), f) != S.size() || fread(D.data(), 4, D.size(), f) != D.size()) { fprintf(stderr, "short read\n"); return 1; }
  fclose(f);
  std::vector<Tri> in(nTri); std::vector<Box> bb(nTri); std::vector<V> ce(nTri); std::vector<int> order(nTri);
  for (int i = 0; i < nTri; i++) {
    const float* p = &T[i * 13]; V a{p[0], p[1], p[2]}, b{p[3], p[4], p[5]}, c{p[6], p[7], p[8]};
    V n = cross(b - a, c - a); float l = std::sqrt(dot(n, n)); n = l > 0 ? n * (1 / l) : V{0, 1, 0};
    in[i] = {a, b - a, c - a, n, {p[9], p[10], p[11]}}; bb[i].add(a); bb[i].add(b); bb[i].add(c); ce[i] = (a + b + c) * (1.f / 3); order[i] = i;
  }
  nodes.reserve(size_t(nTri) * 2 + 4); nodes.push_back({}); build(order, bb, ce, 0, 0, nTri);
  tris.resize(nTri); for (int i = 0; i < nTri; i++) tris[i] = in[order[i]];
  std::vector<V> sun(nSun); for (int k = 0; k < nSun; k++) sun[k] = norm({D[k * 3], D[k * 3 + 1], D[k * 3 + 2]});
  int C = 2 + nSun; std::vector<float> out(size_t(nTex) * C * 3);
  int side = std::max(1, int(std::lround(std::sqrt(double(paths))))); int N = side * side;
  std::atomic<int> done{0}; double t0 = omp_get_wtime();
#pragma omp parallel for schedule(dynamic, 64)
  for (int i = 0; i < nTex; i++) {
    const float* p = &S[size_t(i) * 6]; V P{p[0], p[1], p[2]}, Nn{p[3], p[4], p[5]};
    Rng g{uint64_t(i) * 0x9E3779B97F4A7C15ull + 12345}; g.next(); g.next();
    std::vector<double> acc(size_t(C) * 3, 0.0);
    for (int s = 0; s < N; s++) {
      V o = P, n = Nn, thr{1, 1, 1};
      float u = ((s % side) + g.f()) / side, v = ((s / side) + g.f()) / side;
      for (int b = 0; b < bounces; b++) {
        V d = around(n, u, v); float t; Ray r = ray(o + n * 0.02f, d); int h = trace(r, t);
        if (h < 0) {
          int c = d.y >= 0 ? 0 : 1; float L = d.y >= 0 ? sky(d.y) : 1.f;
          acc[c * 3] += thr.x * L; acc[c * 3 + 1] += thr.y * L; acc[c * 3 + 2] += thr.z * L; break;
        }
        const Tri& q = tris[h]; V m = dot(q.n, d) > 0 ? q.n * -1.f : q.n;
        thr = thr * q.rho; o = r.o + d * t;
        for (int k = 0; k < nSun; k++) {
          float c = dot(m, sun[k]); if (c <= 0) continue;
          V j = norm(sun[k] + V{g.f() - .5f, g.f() - .5f, g.f() - .5f} * 0.009f);
          if (blocked(ray(o + m * 0.02f, j))) continue;
          double* a = &acc[size_t(2 + k) * 3]; a[0] += thr.x * c; a[1] += thr.y * c; a[2] += thr.z * c;
        }
        if (b >= 3) { float q2 = std::min(.95f, std::max(thr.x, std::max(thr.y, thr.z))); if (g.f() > q2) break; thr = thr * (1 / q2); }
        n = m; u = g.f(); v = g.f();
      }
    }
    for (int c = 0; c < C * 3; c++) out[size_t(i) * C * 3 + c] = float(acc[c] / N);
    int dn = ++done; if (dn % std::max(1, nTex / 10) == 0) { fprintf(stderr, "%d%% ", int(100.0 * dn / nTex + .5)); fflush(stderr); }
  }
  fprintf(stderr, "| %d triangles, %d texels, %d paths, %.0f s\n", nTri, nTex, N, omp_get_wtime() - t0);
  FILE* w = fopen(argv[2], "wb"); fwrite(out.data(), 4, out.size(), w); fclose(w); return 0;
}
