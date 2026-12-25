// Path tracer for the baked lighting. Usage: trace scene.bin points.bin out.bin
// scene.bin   i32 nMat, nTri, skyW, skyH | f32 sunDir[3], sunE[3], glowE[3], water[3]
//             mats: f32 albedo[3], emit[3], opacity, closed | tris: f32 p[9] | i32 mat per tri | sky: f32 rgb
// points.bin  i32 nSurf, nProbe | surf: f32 p[3], n[3], spp | probe: f32 p[3], spp
// out.bin     surf: f32 E[3], sun, stderr | probe: f32 E[+x,-x,+y,-y,+z,-z][3], sun, inside
#include <algorithm>
#include <atomic>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <thread>
#include <vector>
using std::vector;
struct V { float x, y, z; };
static inline V operator+(V a, V b) { return {a.x + b.x, a.y + b.y, a.z + b.z}; }
static inline V operator-(V a, V b) { return {a.x - b.x, a.y - b.y, a.z - b.z}; }
static inline V operator*(V a, float k) { return {a.x * k, a.y * k, a.z * k}; }
static inline V operator*(V a, V b) { return {a.x * b.x, a.y * b.y, a.z * b.z}; }
static inline float dot(V a, V b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
static inline V cross(V a, V b) { return {a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x}; }
static inline V norm(V a) { return a * (1.f / std::sqrt(dot(a, a) + 1e-30f)); }
static inline float lum(V c) { return .2126f * c.x + .7152f * c.y + .0722f * c.z; }
static inline float at(const V &v, int k) { return (&v.x)[k]; }
static const float PI = 3.14159265f, INF = 1e30f;

struct Rng { uint64_t s; float f() { s ^= s << 13; s ^= s >> 7; s ^= s << 17; return float((s * 0x2545F4914F6CDD1Dull) >> 40) * (1.f / 16777216.f); } };
static uint64_t mix(uint64_t x) { x += 0x9E3779B97F4A7C15ull; x = (x ^ x >> 30) * 0xBF58476D1CE4E5B9ull; x = (x ^ x >> 27) * 0x94D049BB133111EBull; return (x ^ x >> 31) | 1; }

struct Mat { V a, e; float op, closed; bool nee; };
struct Tri { V p, e1, e2; int m, id; };
struct Node { V lo; int left; V hi; int n; }; // n>0: leaf with triangles from left
static vector<Mat> mats; static vector<Tri> T; static vector<Node> N;
static V sunD, sunE, glowE, water; static int sw, sh; static vector<V> sky;

static void grow(V &lo, V &hi, V p) { lo = {std::min(lo.x, p.x), std::min(lo.y, p.y), std::min(lo.z, p.z)}; hi = {std::max(hi.x, p.x), std::max(hi.y, p.y), std::max(hi.z, p.z)}; }
static float area(V lo, V hi) { V d = hi - lo; return d.x < 0 ? 0 : d.x * d.y + d.y * d.z + d.z * d.x; }
static void build(int node, int a, int b, vector<V> &cen) {
  V lo{INF, INF, INF}, hi{-INF, -INF, -INF}, cl = lo, ch = hi;
  for (int i = a; i < b; i++) { grow(lo, hi, T[i].p); grow(lo, hi, T[i].p + T[i].e1); grow(lo, hi, T[i].p + T[i].e2); grow(cl, ch, cen[T[i].id]); }
  N[node].lo = lo; N[node].hi = hi;
  int ax = -1, cut = 0; const int B = 16; float best = area(lo, hi) * (b - a);
  if (b - a > 3) for (int k = 0; k < 3; k++) {
    float c0 = at(cl, k), w = at(ch, k) - c0; if (w < 1e-5f) continue;
    V l[B], h[B]; int c[B] = {}; for (int i = 0; i < B; i++) l[i] = {INF, INF, INF}, h[i] = {-INF, -INF, -INF};
    for (int i = a; i < b; i++) { int q = std::min(B - 1, int((at(cen[T[i].id], k) - c0) / w * B)); c[q]++; grow(l[q], h[q], T[i].p); grow(l[q], h[q], T[i].p + T[i].e1); grow(l[q], h[q], T[i].p + T[i].e2); }
    float ra[B]; int rc[B]; V L{INF, INF, INF}, H{-INF, -INF, -INF}; int n = 0;
    for (int i = B - 1; i > 0; i--) { if (c[i]) { grow(L, H, l[i]); grow(L, H, h[i]); } n += c[i]; ra[i] = area(L, H); rc[i] = n; }
    L = {INF, INF, INF}; H = {-INF, -INF, -INF}; n = 0;
    for (int i = 0; i < B - 1; i++) { if (c[i]) { grow(L, H, l[i]); grow(L, H, h[i]); } n += c[i]; float s = area(L, H) * n + ra[i + 1] * rc[i + 1] + area(lo, hi) * .7f; if (n && rc[i + 1] && s < best) best = s, ax = k, cut = i; }
  }
  if (ax < 0 && b - a <= 12) { N[node].left = a; N[node].n = b - a; return; }
  int m;
  if (ax >= 0) { float c0 = at(cl, ax), w = at(ch, ax) - c0; m = int(std::partition(T.begin() + a, T.begin() + b, [&](const Tri &t) { return std::min(B - 1, int((at(cen[t.id], ax) - c0) / w * B)) <= cut; }) - T.begin()); }
  else m = (a + b) / 2;
  int l = int(N.size()); N.push_back({}); N.push_back({}); N[node].left = l; N[node].n = 0; build(l, a, m, cen); build(l + 1, m, b, cen);
}
struct Hit { float t; int i; };
// Half-transparent surfaces (crowds, tree crowns) let a ray through at random.
static bool trace(V o, V d, float tmax, Rng &r, Hit &h, bool any) {
  V inv{1 / (std::fabs(d.x) < 1e-9f ? 1e-9f : d.x), 1 / (std::fabs(d.y) < 1e-9f ? 1e-9f : d.y), 1 / (std::fabs(d.z) < 1e-9f ? 1e-9f : d.z)};
  h = {tmax, -1}; int st[96], sp = 0, n = 0;
  auto box = [&](const Node &b) { float x0 = (b.lo.x - o.x) * inv.x, x1 = (b.hi.x - o.x) * inv.x, y0 = (b.lo.y - o.y) * inv.y, y1 = (b.hi.y - o.y) * inv.y, z0 = (b.lo.z - o.z) * inv.z, z1 = (b.hi.z - o.z) * inv.z;
    float a = std::max(std::max(std::min(x0, x1), std::min(y0, y1)), std::max(std::min(z0, z1), 0.f)), c = std::min(std::min(std::max(x0, x1), std::max(y0, y1)), std::min(std::max(z0, z1), h.t)); return a <= c ? a : INF; };
  if (box(N[0]) == INF) return false;
  for (;;) { const Node &q = N[n];
    if (q.n) { for (int i = q.left; i < q.left + q.n; i++) { const Tri &t = T[i]; V p = cross(d, t.e2); float det = dot(t.e1, p); if (std::fabs(det) < 1e-12f) continue; float k = 1 / det; V s = o - t.p; float u = dot(s, p) * k; if (u < 0 || u > 1) continue; V c = cross(s, t.e1); float v = dot(d, c) * k; if (v < 0 || u + v > 1) continue; float x = dot(t.e2, c) * k;
        if (x > 1e-4f && x < h.t) { float op = mats[t.m].op; if (op < 1 && r.f() > op) continue; h = {x, i}; if (any) return true; } } }
    else { float a = box(N[q.left]), b = box(N[q.left + 1]); int l = q.left, g = l + 1; if (b < a) std::swap(a, b), std::swap(l, g); if (a < INF) { if (b < INF) st[sp++] = g; n = l; continue; } }
    if (!sp) break; n = st[--sp]; }
  return h.i >= 0;
}
static bool blocked(V o, V d, float t, Rng &r) { Hit h; return trace(o, d, t, r, h, true); }
static V skyL(V d) { float u = std::atan2(d.x, d.z) / (2 * PI) + .5f, v = std::acos(std::max(-1.f, std::min(1.f, d.y))) / PI; int x = std::min(sw - 1, int(u * sw)), y = std::min(sh - 1, int(v * sh)); return sky[y * sw + x]; }

// Bright emitters are sampled directly. Each 12 m cell keeps every light within 100 m, weighted by power over distance squared.
struct Light { int tri; V c; float pow, area; };
struct Cell { vector<int> l; vector<float> cdf; V c; };
static vector<Light> lights; static vector<int> lightOf; static vector<std::atomic<Cell *>> cells; static V cLo; static int cx, cy, cz; static const float CS = 12, LR = 100;
static Cell *cellAt(V p) { if (lights.empty()) return nullptr; int x = int(std::floor((p.x - cLo.x) / CS)), y = int(std::floor((p.y - cLo.y) / CS)), z = int(std::floor((p.z - cLo.z) / CS)); if (x < 0 || y < 0 || z < 0 || x >= cx || y >= cy || z >= cz) return nullptr;
  auto &slot = cells[(size_t(y) * cz + z) * cx + x]; Cell *c = slot.load(std::memory_order_acquire); if (c) return c;
  c = new Cell; c->c = cLo + V{x + .5f, y + .5f, z + .5f} * CS; float s = 0;
  for (int i = 0; i < int(lights.size()); i++) { V d = lights[i].c - c->c; float q = dot(d, d); if (q < LR * LR) { s += lights[i].pow / std::max(q, 20.f); c->l.push_back(i); c->cdf.push_back(s); } }
  Cell *e = nullptr; if (!slot.compare_exchange_strong(e, c)) { delete c; return e; } return c; }
static bool inCell(const Cell *c, int tri) { int l = lightOf[tri]; if (!c || l < 0) return false; V d = lights[l].c - c->c; return dot(d, d) < LR * LR; }
// Returns light arriving along w (radiance over pdf), or false.
static bool sampleLight(V p, const Cell *c, Rng &r, V &w, V &L) { if (!c || c->l.empty()) return false; float tot = c->cdf.back(), u = r.f() * tot; int k = std::min(int(c->l.size()) - 1, int(std::upper_bound(c->cdf.begin(), c->cdf.end(), u) - c->cdf.begin()));
  float pk = (c->cdf[k] - (k ? c->cdf[k - 1] : 0)) / tot; if (pk <= 0) return false; const Light &l = lights[c->l[k]]; const Tri &t = T[l.tri]; float a = std::sqrt(r.f()), b = r.f(); V q = t.p + t.e1 * (a * (1 - b)) + t.e2 * (a * b), d = q - p; float d2 = dot(d, d), dl = std::sqrt(d2); if (dl < .01f) return false; w = d * (1 / dl);
  float cl = std::fabs(dot(norm(cross(t.e1, t.e2)), w)); if (cl < 1e-4f || blocked(p, w, dl - .01f, r)) return false; L = mats[t.m].e * (cl * l.area / (std::max(d2, .04f) * pk)); return true; }

static void basis(V n, V &a, V &b) { float s = n.z >= 0 ? 1.f : -1.f, k = -1 / (s + n.z), m = n.x * n.y * k; a = {1 + s * n.x * n.x * k, s * m, -s * n.x}; b = {m, s + n.y * n.y * k, -n.y}; }
static V cosDir(V n, float u, float v) { float r = std::sqrt(u), f = 2 * PI * v; V a, b; basis(n, a, b); return norm(a * (r * std::cos(f)) + b * (r * std::sin(f)) + n * std::sqrt(std::max(0.f, 1 - u))); }

// Radiance arriving at o from direction d. inside: set when the first thing seen is the back of a solid.
static V radiance(V o, V d, Rng &r, float *inside) {
  V L{0, 0, 0}, k{1, 1, 1}; const Cell *from = cellAt(o); bool spec = false;
  for (int b = 0; b < 7; b++) {
    float tw = d.y < -1e-5f && o.y > 0 ? -o.y / d.y : INF; Hit h; bool hit = trace(o, d, std::min(tw, 1e5f), r, h, false); V P, n, alb;
    if (!hit && tw >= 1e5f) { L = L + k * skyL(d); break; }
    if (!hit) { P = o + d * tw; P.y = .01f; n = {0, 1, 0}; float c = 1 + d.y, F = .02f + .98f * c * c * c * c * c; if (r.f() < F) { d.y = -d.y; o = P; from = cellAt(o); spec = true; continue; } alb = water; }
    else { const Tri &t = T[h.i]; const Mat &m = mats[t.m]; n = norm(cross(t.e1, t.e2)); bool back = dot(n, d) > 0; if (inside && !b) *inside = back && m.closed > 0; if (back) n = n * -1;
      if (m.e.x + m.e.y + m.e.z > 0 && (spec || !m.nee || !inCell(from, h.i))) L = L + k * m.e;
      alb = m.a; if (alb.x + alb.y + alb.z <= 0) break; P = o + d * h.t + n * .004f; }
    spec = false; V f = k * alb * (1 / PI); float c = dot(n, sunD); if (c > 0 && !blocked(P, sunD, 1e5f, r)) L = L + f * (sunE + glowE) * c;
    from = cellAt(P); V w, e; if (sampleLight(P, from, r, w, e)) { float q = dot(n, w); if (q > 0) L = L + f * e * q; }
    k = k * alb; if (b > 0) { float q = std::min(.95f, std::max(k.x, std::max(k.y, k.z)) * 2); if (r.f() > q) break; k = k * (1 / q); }
    o = P; d = cosDir(n, r.f(), r.f()); }
  float m = std::max(L.x, std::max(L.y, L.z)); return m > 40 ? L * (40 / m) : L; }

static float sunVis(V p, Rng &r, int n) { V a, b; basis(sunD, a, b); int c = 0; for (int i = 0; i < n; i++) { float q = std::sqrt((i + r.f()) / n) * .009f, f = 2 * PI * (i * .618034f + r.f() * .1f); c += !blocked(p, norm(sunD + a * (q * std::cos(f)) + b * (q * std::sin(f))), 1e5f, r); } return float(c) / n; }
static void surface(const float *q, float *out, uint64_t seed) { Rng r{mix(seed)}; V n{q[3], q[4], q[5]}, p = V{q[0], q[1], q[2]} + n * .04f; int N_ = int(q[6]); float a = r.f(), b = r.f(); V E{0, 0, 0}; double s1 = 0, s2 = 0; const Cell *c = cellAt(p);
  float ns = dot(n, sunD), sv = ns > -.1f ? sunVis(p, r, 24) : 0;
  for (int i = 0; i < N_; i++) { float u = a + i * .7548777f, v = b + i * .5698403f; V L = radiance(p, cosDir(n, u - std::floor(u), v - std::floor(v)), r, nullptr) * PI, w, e; if (sampleLight(p, c, r, w, e)) { float k = dot(n, w); if (k > 0) L = L + e * k; } E = E + L; float l = lum(L); s1 += l; s2 += double(l) * l; }
  E = E * (1.f / N_) + glowE * (std::max(0.f, ns) * sv); out[0] = E.x; out[1] = E.y; out[2] = E.z; out[3] = sv; s1 /= N_; s2 /= N_; out[4] = float(std::sqrt(std::max(0., s2 - s1 * s1) / N_)); }
static void probe(const float *q, float *out, uint64_t seed) { Rng r{mix(seed ^ 0x5bd1e995)}; V p{q[0], q[1], q[2]}; int N_ = int(q[3]); float a = r.f(), b = r.f(), in = 0; const Cell *c = cellAt(p); for (int i = 0; i < 20; i++) out[i] = 0;
  auto put = [&](V w, V L) { for (int k = 0; k < 6; k++) { float f = at(w, k / 2) * (k & 1 ? -1 : 1); if (f > 0) { out[k * 3] += L.x * f; out[k * 3 + 1] += L.y * f; out[k * 3 + 2] += L.z * f; } } };
  for (int i = 0; i < N_; i++) { float u = a + i * .7548777f, v = b + i * .5698403f; u = 1 - 2 * (u - std::floor(u)); v = 2 * PI * (v - std::floor(v)); float s = std::sqrt(std::max(0.f, 1 - u * u)), bk = 0; V d{s * std::cos(v), u, s * std::sin(v)}; put(d, radiance(p, d, r, &bk) * (4 * PI / N_)); in += bk; V w, e; if (sampleLight(p, c, r, w, e)) put(w, e * (1.f / N_)); }
  out[18] = sunVis(p, r, 16); put(sunD, glowE * out[18]); out[19] = in / N_; }

template <class X> static void rd(FILE *f, X *p, size_t n) { if (fread(p, sizeof(X), n, f) != n) { fprintf(stderr, "short read\n"); exit(1); } }
int main(int c, char **v) { if (c < 4) return fprintf(stderr, "trace scene.bin points.bin out.bin\n"), 1;
  FILE *f = fopen(v[1], "rb"), *g = fopen(v[2], "rb"); if (!f || !g) return fprintf(stderr, "cannot open input\n"), 1;
  int h[4]; rd(f, h, 4); rd(f, &sunD, 1); rd(f, &sunE, 1); rd(f, &glowE, 1); rd(f, &water, 1); sw = h[2]; sh = h[3];
  for (int i = 0; i < h[0]; i++) { float q[8]; rd(f, q, 8); Mat m{{q[0], q[1], q[2]}, {q[3], q[4], q[5]}, q[6], q[7], false}; m.nee = lum(m.e) > .3f; mats.push_back(m); }
  vector<float> p(size_t(h[1]) * 9); vector<int> mi(h[1]); rd(f, p.data(), p.size()); rd(f, mi.data(), mi.size()); sky.resize(size_t(sw) * sh); rd(f, sky.data(), sky.size()); fclose(f);
  vector<V> cen(h[1]); V lo{INF, INF, INF}, hi{-INF, -INF, -INF};
  for (int i = 0; i < h[1]; i++) { float *q = &p[size_t(i) * 9]; V a{q[0], q[1], q[2]}, b{q[3], q[4], q[5]}, d{q[6], q[7], q[8]}; T.push_back({a, b - a, d - a, mi[i], i}); cen[i] = (a + b + d) * (1 / 3.f); }
  N.reserve(size_t(h[1]) * 2 + 2); N.push_back({}); build(0, 0, h[1], cen);
  lightOf.assign(T.size(), -1); for (int i = 0; i < int(T.size()); i++) if (mats[T[i].m].nee) { V x = cross(T[i].e1, T[i].e2); float a = std::sqrt(dot(x, x)) * .5f; if (a < 1e-7f) continue; lightOf[i] = int(lights.size()); V k = T[i].p + (T[i].e1 + T[i].e2) * (1 / 3.f); lights.push_back({i, k, lum(mats[T[i].m].e) * a, a}); grow(lo, hi, k); }
  if (!lights.empty()) { cLo = lo - V{90, 60, 90}; V s = hi + V{90, 60, 90} - cLo; cx = int(s.x / CS) + 1; cy = int(s.y / CS) + 1; cz = int(s.z / CS) + 1; cells = vector<std::atomic<Cell *>>(size_t(cx) * cy * cz); }
  int k[2]; rd(g, k, 2); vector<float> S(size_t(k[0]) * 7), Q(size_t(k[1]) * 4), A(size_t(k[0]) * 5), B(size_t(k[1]) * 20); rd(g, S.data(), S.size()); rd(g, Q.data(), Q.size()); fclose(g);
  fprintf(stderr, "%zu triangles, %zu light triangles, %d surface points, %d probes\n", T.size(), lights.size(), k[0], k[1]);
  std::atomic<int> next{0}; int tot = k[0] + k[1], step = 256; vector<std::thread> th; int nt = std::max(1u, std::thread::hardware_concurrency());
  for (int i = 0; i < nt; i++) th.emplace_back([&] { for (;;) { int a = next.fetch_add(step); if (a >= tot) return; for (int j = a; j < std::min(tot, a + step); j++) { if (j < k[0]) surface(&S[size_t(j) * 7], &A[size_t(j) * 5], j); else probe(&Q[size_t(j - k[0]) * 4], &B[size_t(j - k[0]) * 20], j); } if (a / step % (tot / step / 10 + 1) == 0) fprintf(stderr, "%d%%\n", int(100. * a / tot)); } });
  for (auto &t : th) t.join();
  f = fopen(v[3], "wb"); fwrite(A.data(), 4, A.size(), f); fwrite(B.data(), 4, B.size(), f); return fclose(f); }
