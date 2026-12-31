#include "kextra.h"
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <math.h>
static void camSet(KPlay *P, KCam c) { P->cam.back = c.back; P->cam.up = c.up; P->cam.ahead = c.ahead; P->cam.lookUp = c.lookUp; }
static void camInit(KPlay *P) { KCam c; P->camRow = ksim_cam_row(P->S); c = ksim_cam(P->S, P->camRow); camSet(P, c); P->cam.far = c.far; P->cam.hop = 0; P->camLeft = 0; P->camSwT = -1; P->camPrev = P->cam; }
static void camStep(KPlay *P) {   /* a new row only when no move is running; the offsets move in 32 equal steps */
  int r; P->camStepped = 0; P->cam.hop = P->S->flipT > 0 ? fmin(1, P->cam.hop + 0.3) : P->cam.hop * 0.91;
  if (P->camLeft > 0) { P->cam.back += P->camVel[0]; P->cam.up += P->camVel[1]; P->cam.ahead += P->camVel[2]; P->cam.lookUp += P->camVel[3]; if (--P->camLeft == 0) camSet(P, P->camTo); return; }
  r = P->camRow < 0 ? -1 : ksim_cam_next(P->S, P->camRow); if (r < 0 || r == P->camRow) return; P->camTo = ksim_cam(P->S, r); P->camRow = r; P->cam.far = P->camTo.far; P->camLeft = 32; P->camStepped = 1;
  P->camVel[0] = (P->camTo.back - P->cam.back) / 32; P->camVel[1] = (P->camTo.up - P->cam.up) / 32; P->camVel[2] = (P->camTo.ahead - P->cam.ahead) / 32; P->camVel[3] = (P->camTo.lookUp - P->cam.lookUp) / 32;
}
void kplay_options(KPlay *P) { KSim *S = P->S; if (!S) return; S->climbLock = P->climb; S->climbFast = P->climbFast; S->convMul = P->convFast ? 4 : 1; S->dashRefill = P->refill; S->dashInf = P->dashInf; S->noCrumble = P->noCrumble; S->soft = P->soft; S->gatePass = P->gatePass; }
int kplay_start(KPlay *P, KFiles *f, const char *stage, int mode) {
  char n[64]; size_t len; unsigned char *js; KOpts o; KInput no; int i, still; static const char SET[] = "STJET"; static const int TL[5] = { 2, 3, 4, 5, 1 };
  snprintf(n, sizeof n, "data/%.7s/play.json", stage); if (!(js = kfiles_read(f, n, &len))) return 0; memset(&o, 0, sizeof o); o.set = SET[mode]; o.noTarget = mode != KM_STORY; if (P->S) ksim_free(P->S);
  P->S = ksim_create((const char *)js, len, &o); free(js); if (!P->S) return 0; snprintf(P->stage, sizeof P->stage, "%s", stage); P->mode = mode; if (mode == KM_EXACT) P->S->goal = ksim_mission(P->S, "exact_mm", 0, 0) / 10;
  memset(&no, 0, sizeof no); no.tap = -1; P->live = P->live && !P->settle && mode != KM_EXTRA ? 150 : 0; for (i = 0; i < (P->live ? 34 : 60); i++) ksim_step(P->S, &no); if (P->settle) for (i = 0, still = 0; i < 180 && still < 6; i++) { ksim_step(P->S, &no); still = P->S->grounded && fabs(P->S->vy) < 1e-3 ? still + 1 : 0; }
  ksim_path_reset(P->S); P->S->frame = 0; P->S->nev = 0; memcpy(P->prevPos, P->S->pos, sizeof P->prevPos); P->prevYaw = P->S->yaw; memcpy(P->prevR, P->S->R, sizeof P->prevR); camInit(P); P->timeLimit = ksim_mission(P->S, "time_limit_n", TL[mode], 10000); if (!(P->timeLimit < 10000)) P->timeLimit = 1e9; else if (P->minute) P->timeLimit += 60;
  memset(P->got, 0, sizeof P->got); P->last = NULL; P->lastO = NULL; P->runHelp = P->runAmore = P->looking = 0; P->lookK = 0; P->air = 0; P->bump = -99; P->turn = 0; P->shake[2] = 0; P->pickT1 = -1000; P->gone = P->fell = 0; kplay_options(P);
  P->lost = P->over = P->walk = P->walkT = P->faceN = P->faceT = P->gear = 0; P->face = 1; kextra_end(P); if (mode == KM_EXTRA && !kextra_start(P, f)) return 0; return 1;
}
/* game.js rumble: a bump into something too big, harder the faster the ball was, and what else happens to it */
static void shake(KPlay *P, double strong, double weak, double ms) { if (P->shake[2] > 0 && fmax(strong, weak * 0.6) < fmax(P->shake[0], P->shake[1] * 0.6)) return; P->shake[0] = strong; P->shake[1] = weak; P->shake[2] = ms; }
static void rumble(KPlay *P, double sp0) {
  const KSim *S = P->S; KTab t; double v, big = 0; int i; ksim_table(S, &t); v = t.speed > 0 ? fmin(1, sp0 / t.speed) : 0;
  for (i = 0; i < S->nev; i++) switch (S->ev[i].type) { case KE_CRUMBLE: shake(P, 0.9, 0.7, 320); break; case KE_CRUSH: case KE_WALLCRUSH: { double k = S->frame - P->bump < 20 && S->frame >= P->bump ? 0.4 : 1; P->bump = S->frame; shake(P, (0.25 + 0.55 * v) * k, (0.2 + 0.3 * v) * k, 160); break; } case KE_DASH: shake(P, 0.25, 0.5, 180); break; case KE_RECOVER: shake(P, 0.7, 0.4, 400); break; case KE_SPLASH: shake(P, 0.2, 0.4, 200); break; case KE_PICKUP: big = fmax(big, S->ev[i].v / fmax(1e-9, S->volume)); break; default: break; }
  if (big > 0.01) shake(P, 0, fmin(0.6, 0.15 + big * 3), 70);
  if (S->cw.on) P->air = 0; else if (!S->grounded) P->air++; else { if (P->air > 10) shake(P, fmin(0.6, P->air / 50.0), 0.2, 140); P->air = 0; }
}
static void idle(KPlay *P) {   /* the run has ended: he stands, in Galaga he goes on walking */
  if (P->x && P->x->kind == KX_GALAGA) { P->face = 0; P->walkT += 1024; P->walk = (P->walk + (P->walkT >> 12)) % 4; P->walkT &= 4095; P->faceT += 2048; P->faceN = (P->faceN + (P->faceT >> 12)) % 4; P->faceT &= 4095; return; }
  P->walk = 0; if (P->face != 1) { P->face = 1; P->faceT = P->faceN = 0; } else { P->faceT += 1024; P->faceN = (P->faceN + (P->faceT >> 12)) % 4; P->faceT &= 4095; } }
void kplay_wait(KPlay *P) { KExtra *x = P->x; P->beat++; if (!P->S->won && !P->lost) P->x = NULL; idle(P); P->x = x; }   /* before a run he stands in Galaga too */
void kplay_drop(KPlay *P) { KSim *S = P->S; KInput no; if (P->live <= 0 || !S) return; P->live--; memset(&no, 0, sizeof no); no.tap = -1; memcpy(P->prevPos, S->pos, sizeof P->prevPos); P->prevYaw = S->yaw; memcpy(P->prevR, S->R, sizeof P->prevR); P->camPrev = P->cam; ksim_step(S, &no); ksim_path_reset(S); S->frame = 0; S->nev = 0; }   /* Calm start off */
void kplay_step(KPlay *P, const KInput *in) {
  KSim *S = P->S; double L, R, sp0 = hypot(S->v[0], S->v[1]); int i, stun = P->x && P->x->kind == KX_PAC && P->x->pac.stun > 0; P->shake[2] = 0; memcpy(P->prevPos, S->pos, sizeof P->prevPos); P->prevYaw = S->yaw; memcpy(P->prevR, S->R, sizeof P->prevR); P->camPrev = P->cam; P->beat++; if (S->won || P->lost) { P->over = 1; S->nev = 0; P->camStepped = 0; if (S->won) camStep(P); idle(P); return; } kplay_mark(P);   /* the pull-back of the camera and the prince go on, nothing else */ if (P->x) { KInput q = *in; kextra_pre(P, &q); ksim_step(S, &q); kextra_mid(P); } else ksim_step(S, in); camStep(P);
  for (i = 0; i < S->nev; i++) if (S->ev[i].type == KE_PICKUP) { int k = (int)(S->ev[i].o->info - S->infos); P->last = S->ev[i].o->info; P->lastAge = 0; if (P->x && !strcmp(P->last->name, "MIJIKEB")) { int j; for (j = 0; j < S->ninfos; j++) if (!strcmp(S->infos[j].name, "MIJIKE")) P->last = &S->infos[j]; } /* the flashing ghost shows as the blue one */ P->lastO = P->x && P->x->kind == KX_PAC ? NULL : S->ev[i].o; P->pickT1 = S->frame; if (k >= 0 && k < 128 && !P->got[k]) P->got[k] = 1; } else if (S->ev[i].type == KE_RECOVER) { P->fell++; memcpy(P->prevPos, S->pos, sizeof P->prevPos); P->prevYaw = S->yaw; memcpy(P->prevR, S->R, sizeof P->prevR); camInit(P); }
  rumble(P, sp0); if (P->x) { kextra_post(P); if (P->x->kind == KX_PAC && P->x->pac.stun > 0 && !stun) shake(P, 0.9, 0.6, 400); if (P->x->kind == KX_GALAGA && P->x->shot) { P->x->shot = 0; shake(P, 0.9, 0.6, 300); } }
  if (!S->won && (P->x ? kextra_time(P) : S->frame / 30.0) >= P->timeLimit) { if (P->mode == KM_TIME || P->mode == KM_EXTRA) S->won = 1; else P->lost = 1; }
  L = in->hasFwd ? fmax(-1, fmin(1, in->fwd - in->turn)) : in->L; R = in->hasFwd ? fmax(-1, fmin(1, in->fwd + in->turn)) : in->R;
  if (S->hitWater) P->gear = 16; else if (P->gear > 0 && !ksim_near_water(S, 0.25)) P->gear--;   /* gearStep in game.js */
  { int input = fabs(L) > 0.2 || fabs(R) > 0.2, stop = S->speed < 0.05, hop = S->flipT > 0, hard = S->brake || S->wheelSpin, sp = hop ? 0 : S->dash ? 2048 : 1024, st, add;   /* princeAnim in game.js */
    if (hop || (!input && !S->dash && stop)) { P->walk = 0; sp = 0; } if (hard) sp = 4096;
    P->walkT += sp; if (P->walkT >= 4096) { P->walk = (P->walk + (P->walkT >> 12)) % 4; P->walkT &= 4095; }
    if (!P->soft) { static const int V[3] = { 2048, 1024, 4096 }; st = hard ? KF_RUN : hop ? KF_STAND : S->dash ? KF_RUN : !input && stop ? KF_STAND : KF_WALK; add = V[st]; }
    else {   /* outside Classic: running pictures when he rolls forward or back, walking ones when he turns or sidesteps, leaning ones when he brakes */
      double dy = S->yaw - P->prevYaw; int along = fabs(S->v[0] * sin(S->yaw) + S->v[1] * cos(S->yaw)) >= hypot(S->v[0], S->v[1]) * 0.6; dy = atan2(sin(dy), cos(dy)); P->turn = hop ? 0 : P->turn * 0.7 + dy * 0.3;
      st = S->wheelSpin || S->dash ? KF_RUN : S->brake ? KF_LEAN : hop ? KF_STAND : P->x && P->x->kind == KX_GALAGA ? (input || !stop ? KF_WALK : KF_STAND) : !stop ? (along ? KF_RUN : KF_WALK) : fabs(P->turn) > 0.01 ? KF_WALK : input ? KF_RUN : KF_STAND; add = st == KF_LEAN ? 768 : S->wheelSpin || S->dash ? 2048 : 1024; }
    if (st != P->face) { P->face = st; P->faceT = P->faceN = 0; } else { P->faceT += add; P->faceN = (P->faceN + (P->faceT >> 12)) % 4; P->faceT &= 4095; } }
}
void kplay_mark(KPlay *P) { if (P->minute || P->dashInf || P->noCrumble || (P->safe && P->x)) P->runHelp = 1; if (P->soft) P->runAmore = 1; }   /* game.js runMark */
void kplay_look_mouse(KPlay *P, double dx, double dy, double w) { if (!P->looking) return; { double m = P->lookEyes ? P->lookZoom : 1; P->lookYaw += dx * 0.007 * m; P->lookPit = fmax(-1.2, fmin(1.2, P->lookPit + dy * 0.005 * m)); P->lookZoom = fmax(P->lookEyes ? 0.25 : 0.6, fmin(P->lookEyes ? 1 : 2.2, P->lookZoom * exp(-w * 0.12))); } }
void kplay_look(KPlay *P, int held, double x, double y, double z, double dt) {   /* game.js lookStep: hold RB or V, the camera goes around the ball. Not in Classic, not in Galaga */
  const KSim *S = P->S; if (P->last && (P->lastAge += dt) > 3.5) P->last = NULL; if (held && (held == 2) != P->lookEyes) { P->lookEyes = held == 2; P->lookK = 0; } P->looking = held && S && !S->won && !P->lost && !P->over && P->soft && !(P->x && P->x->kind == KX_GALAGA); if (P->looking && P->lookK == 0) { P->lookYaw = P->lookPit = 0; P->lookZoom = 1; }
  if (P->looking) { double m = P->lookEyes ? P->lookZoom : 1; P->lookYaw += x * 2.4 * dt * m; P->lookPit = fmax(-1.2, fmin(1.2, P->lookPit - y * 1.3 * dt * m)); P->lookZoom = fmax(P->lookEyes ? 0.25 : 0.6, fmin(P->lookEyes ? 1 : 2.2, P->lookZoom * exp(z * 1.4 * dt))); } else P->lookYaw = atan2(sin(P->lookYaw), cos(P->lookYaw));
  P->lookK = fmax(0, fmin(1, P->lookK + (P->looking ? dt / 0.12 : -dt / 0.3)));
}
void kplay_cam_cut(KPlay *P) { memcpy(P->prevPos, P->S->pos, sizeof P->prevPos); P->prevYaw = P->S->yaw; memcpy(P->prevR, P->S->R, sizeof P->prevR); camInit(P); }
void kplay_end(KPlay *P) { kextra_end(P); ksim_free(P->S); P->S = NULL; }
