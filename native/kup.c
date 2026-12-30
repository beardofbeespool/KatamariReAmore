/* The menu pictures at three or four times the size, with their edges pulled together (uprez.js enlarge). Done when a sheet is loaded */
#include "kup.h"
#include <math.h>
#include <stdlib.h>
#include <string.h>
static void blur(const float *a, int w, int h, double sigma, float *t, float *o) {
  float k[24]; double s = 0; int r = (int)ceil(sigma * 2.5), i, x, y; for (i = -r; i <= r; i++) s += exp(-i * i / (2 * sigma * sigma)); for (i = -r; i <= r; i++) k[i+r] = (float)(exp(-i * i / (2 * sigma * sigma)) / s);
  for (y = 0; y < h; y++) { const float *p = a + (size_t)y * (size_t)w; float *q = t + (size_t)y * (size_t)w; for (x = 0; x < w; x++) { float v = 0; if (x >= r && x < w - r) for (i = -r; i <= r; i++) v += p[x+i] * k[i+r]; else for (i = -r; i <= r; i++) { int z = x + i; v += p[z < 0 ? 0 : z >= w ? w - 1 : z] * k[i+r]; } q[x] = v; } }
  memset(o, 0, (size_t)w * (size_t)h * sizeof *o); for (y = 0; y < h; y++) for (i = -r; i <= r; i++) { int z = y + i; const float *p = t + (size_t)(z < 0 ? 0 : z >= h ? h - 1 : z) * (size_t)w; float *q = o + (size_t)y * (size_t)w, f = k[i+r]; for (x = 0; x < w; x++) q[x] += p[x] * f; }
}
static int in(int v, int n) { return v < 0 ? 0 : v >= n ? n - 1 : v; }
static void grow(const float *a, int w, int h, int K, float *t, float *o) {   /* a cubic (Catmull-Rom) */
  int W = w * K, i, x, y, d[4]; float F[4][4]; for (i = 0; i < K; i++) { double u = (i + 0.5) / K - 0.5, f; d[i] = u < 0 ? -2 : -1; f = u < 0 ? u + 1 : u; F[i][0] = (float)(-0.5 * f + f * f - 0.5 * f * f * f); F[i][1] = (float)(1 - 2.5 * f * f + 1.5 * f * f * f); F[i][2] = (float)(0.5 * f + 2 * f * f - 1.5 * f * f * f); F[i][3] = (float)(-0.5 * f * f + 0.5 * f * f * f); }
  for (y = 0; y < h; y++) { const float *p = a + (size_t)y * (size_t)w; float *q = t + (size_t)y * (size_t)W; for (x = 0; x < w; x++) for (i = 0; i < K; i++) { int b = x + d[i]; *q++ = p[in(b, w)] * F[i][0] + p[in(b + 1, w)] * F[i][1] + p[in(b + 2, w)] * F[i][2] + p[in(b + 3, w)] * F[i][3]; } }
  for (y = 0; y < h; y++) for (i = 0; i < K; i++) { int b = y + d[i]; const float *p0 = t + (size_t)in(b, h) * (size_t)W, *p1 = t + (size_t)in(b + 1, h) * (size_t)W, *p2 = t + (size_t)in(b + 2, h) * (size_t)W, *p3 = t + (size_t)in(b + 3, h) * (size_t)W; float *q = o + ((size_t)y * (size_t)K + (size_t)i) * (size_t)W; for (x = 0; x < W; x++) { float v = p0[x] * F[i][0] + p1[x] * F[i][1] + p2[x] * F[i][2] + p3[x] * F[i][3]; q[x] = v < 0 ? 0 : v > 1 ? 1 : v; } }
}
static float lim(float v, float m) { return v > m ? m : v < -m ? -m : v; }
unsigned char *kup_enlarge(const unsigned char *d, int w, int h, int K, int soft) {
  int W = w * K, H = h * K, c, x, y; size_t n = (size_t)w * (size_t)h, N = n * (size_t)(K * K), i; float *m = malloc((n * 2 + N * 8) * sizeof *m), *src, *tmp, *B[4], *t, *e, *g, *s, far = (soft ? 1.7f : 0.875f) * (float)(K * K), most = 0.6f * (float)K; unsigned char *o = calloc(N, 4); if (!m || !o) { free(m); free(o); return NULL; }
  src = m; tmp = m + n; t = m + n * 2; e = t + N; g = e + N; s = g + N; for (c = 0; c < 4; c++) B[c] = s + N * (size_t)(c + 1);
  for (c = 0; c < 4; c++) { for (i = 0; i < n; i++) src[i] = c == 3 ? d[i*4+3] / 255.f : d[i*4+(size_t)c] / 255.f * (d[i*4+3] / 255.f); blur(src, w, h, soft ? 0.72 : 0.45, tmp, t); memcpy(src, t, n * sizeof *t); grow(src, w, h, K, t, B[c]); }
  for (i = 0; i < N; i++) e[i] = 0.3f * B[0][i] + 0.59f * B[1][i] + 0.11f * B[2][i] + 0.5f * B[3][i]; blur(e, W, H, 0.25 * K, t, g); memset(e, 0, N * sizeof *e);
  for (y = 1; y < H - 1; y++) for (x = 1; x < W - 1; x++) { size_t p = (size_t)y * (size_t)W + (size_t)x; float a = (g[p+1] - g[p-1]) / 2, b = (g[p+(size_t)W] - g[p-(size_t)W]) / 2, v = sqrtf(a * a + b * b) * (float)K; e[p] = v > 0.5f ? 0.5f : v; } blur(e, W, H, (soft ? 0.383 : 0.3) * K, t, s);
  for (y = 0; y < H; y++) for (x = 0; x < W; x++) {
    size_t p = (size_t)y * (size_t)W + (size_t)x, q; float X = (float)x, Y = (float)y, fx, fy, a, b, f, z, al; int x0, y0; if (x && y && x < W - 1 && y < H - 1) { X -= lim((s[p+1] - s[p-1]) / 2 * far, most); Y -= lim((s[p+(size_t)W] - s[p-(size_t)W]) / 2 * far, most); } X = X < 0 ? 0 : X > W - 1.001f ? W - 1.001f : X; Y = Y < 0 ? 0 : Y > H - 1.001f ? H - 1.001f : Y;
    x0 = (int)X; y0 = (int)Y; if (x0 > W - 2) x0 = W - 2; if (y0 > H - 2) y0 = H - 2; fx = X - (float)x0; fy = Y - (float)y0; q = (size_t)y0 * (size_t)W + (size_t)x0; a = (1 - fx) * (1 - fy); b = fx * (1 - fy); f = (1 - fx) * fy; z = fx * fy;
#define AT(k) (B[k][q] * a + B[k][q+1] * b + B[k][q+(size_t)W] * f + B[k][q+(size_t)W+1] * z)
    if ((al = AT(3)) > 0.002f) { for (c = 0; c < 3; c++) { float v = AT(c) * 255 / al; o[p*4+(size_t)c] = (unsigned char)(v > 255 ? 255 : v + 0.5f); } o[p*4+3] = (unsigned char)(al * 255 + 0.5f); } }
  free(m); return o;
}
