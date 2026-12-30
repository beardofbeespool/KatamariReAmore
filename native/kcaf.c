/* Apple CAF sound (the game's own files): PCM 8 and 16 bit, and IMA4. The library is kcaf_open, kcaf_step, and kcaf_close; the program at the end is for check.js */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <stdint.h>
#include "ksound.h"

static const int32_t IMA_STEP[89] = {
     7,   8,   9,  10,  11,  12,  13,  14,  16,  17,  19,
    21,  23,  25,  28,  31,  34,  37,  41,  45,  50,  55,
    60,  66,  73,  80,  88,  97, 107, 118, 130, 143, 157,
   173, 190, 209, 230, 253, 279, 307, 337, 371, 408, 449,
   494, 544, 598, 658, 724, 796, 876, 963,1060,1166,1282,
  1411,1552,1707,1878,2066,2272,2499,2749,3024,3327,3660,
  4026,4428,4871,5358,5894,6484,7132,7845,8630,9493,10442,
 11487,12635,13899,15289,16818,18500,20350,22385,24623,27086,29794,
 32767
};
static const int32_t IMA_INDEX[8] = { -1, -1, -1, -1, 2, 4, 6, 8 };

static uint32_t be32(const uint8_t *p) { return (uint32_t)p[0] << 24 | (uint32_t)p[1] << 16 | (uint32_t)p[2] << 8 | p[3]; }

/* 16 bit samples, channels side by side. A long track takes a third of a second, so it can be unpacked in pieces: kcaf_open gives the size and the memory (silence at first), kcaf_step the next samples */
struct KCaf { unsigned char *buf; size_t audio, n, at, ch; int ima, bits, little; int32_t pred[8], idx[8]; int16_t *o; };
KCaf *kcaf_open(unsigned char *buf, size_t len, double *rate, int *channels, size_t *frames, int16_t **out) {   /* keeps buf, which kcaf_close frees; NULL when the file is not one of the three kinds, and buf stays the caller's */
  size_t pos = 8, audio = 0, alen = 0, n, ch = 0; uint32_t fmt = 0, flags = 0, bits = 0; double sr = 0; int have = 0; KCaf *q;
  while (pos + 12 <= len) {
    uint32_t type = be32(buf + pos); int64_t size = (int64_t)((uint64_t)be32(buf + pos + 4) << 32 | be32(buf + pos + 8)); size_t body = pos + 12, bl;
    if (size < 0 && type != 0x64617461u) break; bl = size < 0 || (uint64_t)size > len - body ? len - body : (size_t)size;
    if (type == 0x64657363u && bl >= 32 && !fmt) { uint64_t b = (uint64_t)be32(buf + body) << 32 | be32(buf + body + 4); memcpy(&sr, &b, 8); fmt = be32(buf + body + 8); flags = be32(buf + body + 12); ch = be32(buf + body + 24); bits = be32(buf + body + 28); }
    else if (type == 0x64617461u && bl >= 4 && !have) { audio = body + 4; alen = bl - 4; have = 1; }
    pos = body + bl;
  }
  if (!have || !(sr > 0) || ch < 1 || ch > 8) return NULL;
  if (fmt == 0x6c70636du && (bits == 16 || bits == 8)) n = alen / (ch * bits / 8); else if (fmt == 0x696d6134u) n = alen / (ch * 34) * 64; else return NULL;   /* lpcm; ima4: 34 bytes hold 64 samples of one channel */
  if (!(q = calloc(1, sizeof *q))) return NULL; if (!(q->o = calloc(n * ch + 1, 2))) { free(q); return NULL; }
  q->buf = buf; q->audio = audio; q->n = n; q->ch = ch; q->ima = fmt == 0x696d6134u; q->bits = (int)bits; q->little = (flags & 2) != 0; *rate = sr; *channels = (int)ch; *frames = n; *out = q->o; return q;
}
int kcaf_step(KCaf *K, size_t frames) {   /* about this many more; 1 when everything is there */
  size_t end = frames >= K->n - K->at ? K->n : K->at + (frames + 63) / 64 * 64, i, c, g, ch = K->ch; int16_t *o = K->o; if (end > K->n) end = K->n;
  if (!K->ima) for (i = K->at * ch; i < end * ch; i++) { const uint8_t *q = K->buf + K->audio + i * (size_t)(K->bits / 8); o[i] = K->bits == 8 ? (int16_t)((int8_t)q[0] * 256) : K->little ? (int16_t)(q[0] | q[1] << 8) : (int16_t)(q[0] << 8 | q[1]); }
  else for (g = K->at / 64; g < end / 64; g++) for (c = 0; c < ch; c++) {
      const uint8_t *q = K->buf + K->audio + (g * ch + c) * 34; int h = q[0] << 8 | q[1], p9 = h >> 7, ix = h & 0x7f, k; int32_t pr; if (p9 > 255) p9 -= 512; pr = p9 * 128; if (ix > 88) ix = 88;
      if (ix == K->idx[c] && abs((int)(pr - K->pred[c])) <= 0x7f) pr = K->pred[c];
      for (k = 0; k < 64; k++) { int nib = k & 1 ? q[2 + (k >> 1)] >> 4 : q[2 + (k >> 1)] & 15; int32_t step = IMA_STEP[ix], d = step >> 3; if (nib & 4) d += step; if (nib & 2) d += step >> 1; if (nib & 1) d += step >> 2; pr = nib & 8 ? pr - d : pr + d; if (pr > 32767) pr = 32767; if (pr < -32768) pr = -32768; ix += IMA_INDEX[nib & 7]; if (ix < 0) ix = 0; if (ix > 88) ix = 88; o[(g * 64 + (size_t)k) * ch + c] = (int16_t)pr; }
      K->pred[c] = pr; K->idx[c] = ix;
    }
  K->at = end; return K->at >= K->n;
}
void kcaf_close(KCaf *K) { if (K) { free(K->buf); free(K); } }   /* the samples stay */

#ifdef KCAF_MAIN
int main(int argc, char **argv) {
  FILE *f = argc > 1 ? fopen(argv[1], "rb") : NULL; long n; unsigned char *b; double r; int ch, c; size_t fr, i; int16_t *o; KCaf *K; uint64_t h = 14695981039346656037ull; if (!f) return 1;
  fseek(f, 0, SEEK_END); n = ftell(f); rewind(f); b = malloc((size_t)n + 1); if (!b || fread(b, 1, (size_t)n, f) != (size_t)n) return 1; fclose(f); K = kcaf_open(b, (size_t)n, &r, &ch, &fr, &o); if (!K) { printf("ERR\n"); return 1; } while (!kcaf_step(K, 1000)) { }
  for (c = 0; c < ch; c++) for (i = 0; i < fr; i++) { unsigned u = (uint16_t)o[i * (size_t)ch + (size_t)c]; h = (h ^ (u & 255)) * 1099511628211ull; h = (h ^ (u >> 8)) * 1099511628211ull; }
  printf("%.17g %d %lu %016llx\n", r, ch, (unsigned long)fr, (unsigned long long)h); free(o); kcaf_close(K); return 0;
}
#endif
