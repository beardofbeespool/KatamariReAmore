/* Save files, the same as in saves.js. That file explains the format.
 *
 * This version keeps a name and a number for everything (ksave.h), the web version keeps JSON. What is called differently:
 *   web                                     native
 *   records.S001.story                      S001.story        recordsClassic.S001.story is C001.story
 *   records.S001.timeattack                 S001.time
 *   records.S001.exactMm                    S001.exact
 *   exactPerfect, or exactMm <= exactTol    S001.exactk       2 perfect, 1 close, 0 far off
 *   collection.ach.CARD                     ach1.1            pack and place in the list
 *   collection.extra[0]                     extra1
 *   collection.alb.S001["Name"]             S001.got0, got1   one bit for each kind of object, in the order of the stage's play.json
 *   storySeen [1]                           seen.1
 *   settings                                opt.*, own.*, vol.*, mute, lang, key.*
 */
#include <setjmp.h>
#include <math.h>
#include <stdarg.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
/* The JSON reader ends the program when a file is broken. That is right for the game's own data, but a broken save file is the player's: here it jumps back into ksaveio_import instead */
static jmp_buf BROKEN;
#define exit(code) longjmp(BROKEN, 1)
#define KJSON_LIB
#include "kjson.c"
#undef exit
#include "ksaveio.h"
#include "kstr.h"

static const char FORMAT[] = "katamari-re-amore-save";
enum { VERSION = 1, STAGES = 21, KINDS = 64 };   /* KINDS: what fits into got0 and got1 */
/* The options and how they are set when nothing was saved yet, as in kpause.inc. tests/native_saves.js compares the two */
static const struct { const char *key; int on; } OPTS[] = { { "minute", 0 }, { "dashinf", 0 }, { "nocrumble", 0 }, { "refill", 1 }, { "bkclock", 1 }, { "climb", 1 }, { "far", 1 }, { "wide", 1 }, { "ballflat", 1 }, { "convfast", 0 }, { "settle", 1 }, { "gatepass", 1 }, { "royalwarp", 1 }, { "quiet", 1 }, { "climbfast", 1 }, { "cutout", 0 }, { "cutbig", 0 }, { "pickleft", 1 }, { "modetext", 1 }, { "perfect", 1 }, { "sizeroll", 1 }, { "kbsmooth", 0 }, { "pachud", 1 }, { "combo3", 1 }, { "keeptouch", 0 }, { "dots", 1 }, { "safe", 0 }, { "rumble", 1 }, { "fps", 0 }, { "onestick", 0 } };
enum { NOPTS = sizeof OPTS / sizeof *OPTS, NPRESET = NOPTS - 3 };   /* the last three belong to no preset */
/* The objects of the achievements, as in kui.c */
static const char *const ACH[3][13] = { { "CHECKBOARD", "CARD", "SKULL", "MANTANKEN_D", "SALE", "COFFIN", "CHINAMENU", "KIRIN", "SPACEDOG", "CHAKURIKU", "GRANGE", "SEADRA", "BERRY" }, { "MASCOT", "MONOCYCLE", "MANHOLE", "OBELISK", "BEEFBONE", "BIGMONEY", "REDBEANS", "SHERIFF", "ROSETTA", "SHIP06", "TAXFREE", "COLTOWER", "FISH04_D" }, { "GREETING", "PICTUREBOOK", "TOOTHFAIRY", "MANBALLOON_D", "WOLFMAN", "JACK02", "GUARD", "TABLESOCCER", "HOTDOGSHOP", "TURKEY", "GASBAG", "CHERRY", "BOSSGALAGA" } };
/* The records where more is better, and one where less is. web: the name in the file */
static const struct { const char *web, *own; int less; } RECS[] = { { "story", "story", 1 }, { "timeattack", "time", 0 }, { "eternal", "eternal", 0 }, { "score", "score", 0 } };
enum { NRECS = sizeof RECS / sizeof *RECS };

/* ---- reading JSON ---- */
static const Node *get(const Node *o, const char *k) { size_t i; if (o && o->type == N_OBJ) for (i = 0; i < o->u.obj.n; i++) if (!strcmp(o->u.obj.kv[i].k, k)) return o->u.obj.kv[i].val; return NULL; }
static const Node *at(const Node *a, size_t i) { return a && a->type == N_ARR && i < a->u.arr.n ? a->u.arr.v[i] : NULL; }
static const char *str(const Node *n) { return n && n->type == N_STR ? n->u.str.s : NULL; }
static double num(const Node *n, double none) { return n && n->type == N_NUM && n->u.num >= 0 && n->u.num < 1e15 ? n->u.num : none; }   /* a size, a time, or a number of something: never below 0 */
static int yes(const Node *n) { return n && ((n->type == N_BOOL && n->u.b) || (n->type == N_NUM && n->u.num != 0)); }
static Node *parse(const char *text, size_t n) { Parser q; Node *r; q.p = text; q.end = text + n; q.depth = 0; r = parse_value(&q); return r; }

/* ---- the save by name. C: Classic's records ---- */
static double val(const KSave *V, int classic, int stage, const char *what, double none) { char k[32]; snprintf(k, sizeof k, "%c%03d.%s", classic ? 'C' : 'S', stage, what); return ksave_get(V, k, none); }
static void put(KSave *V, int classic, int stage, const char *what, double v) { char k[32]; snprintf(k, sizeof k, "%c%03d.%s", classic ? 'C' : 'S', stage, what); ksave_set(V, k, v); }
static double opt(const KSave *V, const char *group, const char *key, double none) { char k[40]; snprintf(k, sizeof k, "%s%s", group, key); return ksave_get(V, k, none); }
static void setOpt(KSave *V, const char *group, const char *key, double v) { char k[40]; snprintf(k, sizeof k, "%s%s", group, key); ksave_set(V, k, v); }

/* ---- the names of a stage's objects, in the order of the bits. The caller frees the tree the names live in ---- */
static int kinds(KFiles *f, int stage, Node **tree, const char *name[KINDS]) {
  char p[40]; size_t n; unsigned char *b; const Node *info; int i, c = 0; *tree = NULL; if (!f) return 0; snprintf(p, sizeof p, "data/S%03d/play.json", stage); if (!(b = kfiles_read(f, p, &n))) return 0;
  *tree = parse((const char *)b, n); free(b); info = get(*tree, "info"); if (!info || info->type != N_OBJ) return 0;
  for (i = 0; i < KINDS && i < (int)info->u.obj.n; i++) { const char *s = str(get(info->u.obj.kv[i].val, "label")); name[c++] = s && *s ? s : info->u.obj.kv[i].k; }   /* the name the web version saves an object under */
  return c;
}

/* ---- export ---- */
typedef struct { char *s; size_t n, cap; int failed; } Text;
static void add(Text *t, const char *f, ...) {
  va_list a; int l; char *s; va_start(a, f); l = vsnprintf(NULL, 0, f, a); va_end(a); if (l < 0 || t->failed) { t->failed = 1; return; }
  if (t->n + (size_t)l + 1 > t->cap) { t->cap = (t->n + (size_t)l + 1) * 2; if (!(s = realloc(t->s, t->cap))) { t->failed = 1; return; } t->s = s; }
  va_start(a, f); vsnprintf(t->s + t->n, (size_t)l + 1, f, a); va_end(a); t->n += (size_t)l;
}
static void quote(Text *t, const char *s) { add(t, "\""); for (; *s; s++) if (*s == '"' || *s == '\\') add(t, "\\%c", *s); else if ((unsigned char)*s < 32) add(t, "\\u%04x", *s); else add(t, "%c", *s); add(t, "\""); }
/* "name": what comes before the next entry, a comma for all but the first */
static void item(Text *t, int *n, const char *name) { add(t, *n ? ", " : " "); ++*n; quote(t, name); add(t, ": "); }
static void records(Text *t, const KSave *V, int classic) {
  int st, i, stages = 0; add(t, "{");
  for (st = 1; st <= STAGES; st++) { int n = 0; char id[8]; Text r = { 0 }; double ex = val(V, classic, st, "exact", -1), mark = val(V, classic, st, "exactk", -1);
    if (val(V, classic, st, "cleared", 0) != 0) { item(&r, &n, "cleared"); add(&r, "true"); }
    for (i = 0; i < NRECS; i++) { double v = val(V, classic, st, RECS[i].own, 0); if (v <= 0) continue; item(&r, &n, RECS[i].web); add(&r, "%.10g", v); if (i == 1 || i == 2) { char fl[24]; snprintf(fl, sizeof fl, "fl_%s", RECS[i].web); item(&r, &n, fl); add(&r, "1"); } }   /* fl_: rounded down, as everything here is */
    if (ex >= 0) { item(&r, &n, "exactMm"); add(&r, "%.10g", ex); item(&r, &n, "exactTol"); add(&r, "%.10g", mark >= 1 ? ex : 0); item(&r, &n, "exactPerfect"); add(&r, mark == 2 ? "true" : "false"); }   /* only the mark is kept here, so the tolerance is one that gives the same mark */
    if (n) { snprintf(id, sizeof id, "S%03d", st); add(t, stages ? ",\n  " : "\n  "); add(t, "\"%s\": {%s }", id, r.s ? r.s : ""); stages++; } if (r.failed) t->failed = 1; free(r.s); }
  add(t, " }");
}
static void switches(Text *t, const KSave *V, const char *group, int count) { int i, n = 0; add(t, "{"); for (i = 0; i < count; i++) { item(t, &n, OPTS[i].key); add(t, opt(V, group, OPTS[i].key, OPTS[i].on) != 0 ? "true" : "false"); } }   /* the caller closes it */
char *ksaveio_export(const KSave *V, KFiles *f) {
  Text t = { 0 }; int i, j, st, n; char day[40] = ""; time_t now = time(NULL); struct tm *g = gmtime(&now); if (g) strftime(day, sizeof day, "%Y-%m-%dT%H:%M:%SZ", g);
  if (setjmp(BROKEN)) return NULL;   /* the game's own data cannot be read */
  add(&t, "{\n \"format\": \"%s\",\n \"version\": %d,\n \"savedAt\": \"%s\",\n \"savedBy\": \"native\",\n \"records\": ", FORMAT, VERSION, day); records(&t, V, 0); add(&t, ",\n \"recordsClassic\": "); records(&t, V, 1);
  add(&t, ",\n \"collection\": {\n  \"ach\": {"); for (n = i = 0; i < 3; i++) for (j = 0; j < 13; j++) { char k[16]; snprintf(k, sizeof k, "ach%d.%d", i + 1, j); if (ksave_get(V, k, 0) != 0) { item(&t, &n, ACH[i][j]); add(&t, "1"); } }
  add(&t, " },\n  \"extra\": [%d, %d, %d],\n  \"alb\": {", ksave_get(V, "extra1", 0) != 0, ksave_get(V, "extra2", 0) != 0, ksave_get(V, "extra3", 0) != 0);
  for (i = 0, st = 1; st <= STAGES; st++) { Node *tree; const char *name[KINDS]; unsigned a = (unsigned)val(V, 0, st, "got0", 0), b = (unsigned)val(V, 0, st, "got1", 0); int c, m = 0; if (!a && !b) continue; c = kinds(f, st, &tree, name);
    for (j = 0; j < c; j++) { int k; if (!((j < 32 ? a >> j : b >> (j - 32)) & 1)) continue; for (k = 0; k < j; k++) if (((k < 32 ? a >> k : b >> (k - 32)) & 1) && !strcmp(name[k], name[j])) break; if (k < j) continue;   /* two kinds with one name are one object in the Collection */
      if (!m) add(&t, "%s\n   \"S%03d\": {", i++ ? "," : "", st); item(&t, &m, name[j]); add(&t, "1"); }
    if (m) add(&t, " }"); if (tree) free_node(tree); }
  add(&t, " }\n },\n \"storySeen\": ["); for (n = 0, i = 1; i <= 3; i++) { char k[16]; snprintf(k, sizeof k, "seen.%d", i); if (ksave_get(V, k, 0) != 0) add(&t, "%s%d", n++ ? ", " : "", i); }
  add(&t, "],\n \"settings\": {\n  \"options\": "); switches(&t, V, "opt.", NOPTS); add(&t, ", \"openAll\": %s, \"mig1222\": 1, \"mig1227\": 1 }", ksave_get(V, "openAll", 0) != 0 ? "true" : "false");   /* mig: options.js has nothing to bring up to date in them */
  add(&t, ",\n  \"look\": { \"light\": %d, \"filter\": %d },\n  \"volume\": { \"music\": %d, \"sfx\": %d },\n  \"muted\": %s", (int)ksave_get(V, "opt.light", 0), (int)ksave_get(V, "opt.tex", 0), (int)ksave_get(V, "vol.music", 10), (int)ksave_get(V, "vol.sfx", 10), ksave_get(V, "mute", 0) != 0 ? "true" : "false");
  i = (int)ksave_get(V, "lang", -1); if (i >= 0 && i < KLANGS) add(&t, ",\n  \"language\": \"%s\"", KLANG_ID[i]);
  if (ksave_get(V, "own", 0) != 0) { add(&t, ",\n  \"custom\": { \"o\": "); switches(&t, V, "own.", NPRESET); add(&t, " }, \"light\": %d, \"filter\": %d }", (int)ksave_get(V, "own.light", 0), (int)ksave_get(V, "own.tex", 0)); }
  add(&t, ",\n  \"nativeKeys\": {"); for (n = i = 0; i < V->n; i++) if (!strncmp(V->e[i].k, "key.", 4)) { item(&t, &n, V->e[i].k); add(&t, "%d", (int)V->e[i].v); }
  add(&t, " }\n }\n}\n"); if (t.failed) { free(t.s); return NULL; } return t.s;
}

/* ---- import ---- */
static int empty(const KSave *V) { int i; for (i = 0; i < V->n; i++) { const char *k = V->e[i].k; if (V->e[i].v != 0 && (((*k == 'S' || *k == 'C') && k[1] >= '0' && k[1] <= '9') || !strncmp(k, "ach", 3) || !strncmp(k, "extra", 5))) return 0; } return 1; }
static void takeRecords(KSave *V, const Node *all, int classic) {
  int st, i; for (st = 1; st <= STAGES; st++) { char id[8]; const Node *r; double v, old; snprintf(id, sizeof id, "S%03d", st); if (!(r = get(all, id))) continue;
    if (!classic && yes(get(r, "cleared"))) put(V, 0, st, "cleared", 1);
    for (i = 0; i < NRECS; i++) { v = num(get(r, RECS[i].web), 0); old = val(V, classic, st, RECS[i].own, 0); if (v > 0 && (old <= 0 || (RECS[i].less ? v < old : v > old))) put(V, classic, st, RECS[i].own, v); }
    v = num(get(r, "exactMm"), -1); old = val(V, classic, st, "exact", -1); if (v >= 0 && (old < 0 || v < old)) { put(V, classic, st, "exact", v); put(V, classic, st, "exactk", v == 0 || yes(get(r, "exactPerfect")) ? 2 : v <= num(get(r, "exactTol"), -1)); } }
}
static void takeCollection(KSave *V, KFiles *f, const Node *c) {
  const Node *ach = get(c, "ach"), *ex = get(c, "extra"), *alb = get(c, "alb"); int i, j, st; char k[16];
  for (i = 0; i < 3; i++) { for (j = 0; j < 13; j++) if (yes(get(ach, ACH[i][j]))) { snprintf(k, sizeof k, "ach%d.%d", i + 1, j); ksave_set(V, k, 1); } if (yes(at(ex, (size_t)i))) { snprintf(k, sizeof k, "extra%d", i + 1); ksave_set(V, k, 1); } }
  for (st = 1; st <= STAGES; st++) { char id[8]; const Node *names; Node *tree; const char *name[KINDS]; unsigned a, b; int n; snprintf(id, sizeof id, "S%03d", st); if (!(names = get(alb, id))) continue; n = kinds(f, st, &tree, name); a = (unsigned)val(V, 0, st, "got0", 0); b = (unsigned)val(V, 0, st, "got1", 0);
    for (j = 0; j < n; j++) if (yes(get(names, name[j]))) { if (j < 32) a |= 1u << j; else b |= 1u << (j - 32); }
    if (a) put(V, 0, st, "got0", a); if (b) put(V, 0, st, "got1", b); if (tree) free_node(tree); }
}
static void takeSwitches(KSave *V, const Node *o, const char *group, int count) { int i; for (i = 0; i < count; i++) { const Node *v = get(o, OPTS[i].key); if (v) setOpt(V, group, OPTS[i].key, yes(v)); } }
static void takeLook(KSave *V, const Node *l, const char *group) { double a = num(get(l, "light"), 0), b = num(get(l, "filter"), 0); setOpt(V, group, "light", a == 1 || a == 2 || a == 3 ? a : 0); setOpt(V, group, "tex", b == 1 || b == 2 ? b : 0); }
static void takeSettings(KSave *V, const Node *s) {
  const Node *o = get(s, "options"), *v = get(s, "volume"), *c = get(s, "custom"), *k = get(s, "nativeKeys"); const char *l = str(get(s, "language")); double m; size_t i;
  if (o) { takeSwitches(V, o, "opt.", NOPTS); ksave_set(V, "openAll", yes(get(o, "openAll"))); ksave_set(V, "mig1227", 1); } if (get(s, "look")) takeLook(V, get(s, "look"), "opt.");
  if ((m = num(get(v, "music"), 99)) <= 10) ksave_set(V, "vol.music", floor(m + 0.5)); if ((m = num(get(v, "sfx"), 99)) <= 10) ksave_set(V, "vol.sfx", floor(m + 0.5)); if (get(s, "muted")) ksave_set(V, "mute", yes(get(s, "muted")));
  if (l) for (i = 0; i < KLANGS; i++) if (!strcmp(l, KLANG_ID[i]) && (i != 6 || ksave_get(V, "korean", 0) != 0)) ksave_set(V, "lang", (double)i);   /* Korean is hidden unless it was asked for */
  if (get(c, "o")) { takeSwitches(V, get(c, "o"), "own.", NPRESET); takeLook(V, c, "own."); ksave_set(V, "own", 1); }
  if (k && k->type == N_OBJ) for (i = 0; i < k->u.obj.n; i++) { int a, b, end = 0; const char *n = k->u.obj.kv[i].k; const Node *q = k->u.obj.kv[i].val; if (sscanf(n, "key.%2d.%1d%n", &a, &b, &end) == 2 && !n[end] && a >= 0 && a < 12 && b >= 0 && b < 4 && q->type == N_NUM && q->u.num >= -1 && q->u.num < 2000) ksave_set(V, n, floor(q->u.num)); }
}
int ksaveio_import(KSave *V, KFiles *f, const char *text, size_t n) {
  Node *root; const char *s; double ver; int fresh = empty(V); KSave *W;
  if (n > 2 && !memcmp(text, "\xef\xbb\xbf", 3)) { text += 3; n -= 3; }   /* a byte order mark, as some editors write it */
  if (!n || !(W = malloc(sizeof *W))) return KIO_BAD; *W = *V; W->path[0] = 0;   /* a copy without a file: V changes only when everything went well */
  if (setjmp(BROKEN)) { free(W); return KIO_BAD; } root = parse(text, n);
  s = str(get(root, "format")); ver = num(get(root, "version"), 0); if (!s || strcmp(s, FORMAT) || ver < 1 || ver != floor(ver) || ver > VERSION) { int r = s && !strcmp(s, FORMAT) && ver > VERSION ? KIO_NEWER : KIO_BAD; free_node(root); free(W); return r; }
  takeRecords(W, get(root, "records"), 0); takeRecords(W, get(root, "recordsClassic"), 1); takeCollection(W, f, get(root, "collection"));
  { const Node *seen = get(root, "storySeen"); size_t i; for (i = 0; i < 3; i++) { double p = num(at(seen, i), 0); char k[16]; if (p != 1 && p != 2 && p != 3) continue; snprintf(k, sizeof k, "seen.%d", (int)p); ksave_set(W, k, 1); } }
  if (fresh) takeSettings(W, get(root, "settings"));
  free_node(root); ksave_all(V, W); free(W); return fresh ? KIO_SETTINGS : KIO_PROGRESS;
}
