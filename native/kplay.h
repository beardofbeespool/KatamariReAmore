/* One run of a stage, without drawing: the parts of game.js around the simulation (start, camera, clock, the prince's walk) */
#ifndef KPLAY_H
#define KPLAY_H
#include "kfiles.h"
#include "sim/ksim.h"
enum { KF_WALK, KF_STAND, KF_RUN, KF_LEAN };              /* face: the rows of pictures for the prince in the corner */
enum { KM_STORY, KM_TIME, KM_EXACT, KM_ETERNAL, KM_EXTRA };   /* KM_EXTRA: Pac-Man (S007), Kuma (S014), Galaga (S021) */
typedef struct {
  KSim *S; char stage[8]; int mode, lost, over; double timeLimit;              /* seconds; 1e9 for no limit */
  double prevPos[3], prevYaw, prevR[9]; struct { double back, up, ahead, lookUp, far, hop; } cam, camPrev;   /* camPrev: one step earlier, for the pictures in between */ KCam camTo; double camVel[4], camSw, camSwV, camSwT; /* the swing over the ball at a wall, in degrees, and when it was last moved, in frames; -1: jump */ int camRow, camLeft, camStepped;
  unsigned char got[128]; int gone, fell;                                                 /* got: the kinds rolled up in this run, by number in the stage's list; gone: the King has taken the ball */
  int minute, climb, refill, dashInf, noCrumble, gatePass, convFast, climbFast, quiet;                /* options that change the run, read at the start */
  struct KExtra *x; double steer, swing;                                           /* the extra stage; steer: only left (-1) and right (1), for Galaga; swing: how far the prince walks round the ball there */
  int beat;   /* steps for the pictures in the corners: they go on while the King speaks */
  int walk, walkT, face, faceN, faceT, gear; double turn, shake[3]; int air, bump; /* what the gamepad should do now: strong and weak motor 0 to 1, and for how many ms */ int live, pacAll; /* frames the ball may still bounce while the King opens the stage; set to 1 before kplay_start to ask for it */ int soft, far, wide, settle, ballFlat, backClock, cutout, pickLeft, modeText, perfect, pacHud, combo3, kbSmooth, oneStick, keepTouch, look, filter; const KInfo *last; double lastAge; /* seconds since it was rolled up: its window goes after 3.5 */ const KObj *lastO; int runHelp, runAmore; /* a run that had one of Easy's helps, or was not Classic all the way (records) */ int looking, lookEyes /* 1: Prince Look */; double lookK, lookYaw, lookPit, lookZoom; int rumble, safe; /* ghosts and bullets do no harm */ /* Royal Look */ int dots, pickT1; /* the frame of the last pickup */                            /* options, as in the pause menu */
} KPlay;
int  kplay_start(KPlay *P, KFiles *f, const char *stage, int mode);            /* set the options first; 0 if the stage is not there */
void kplay_step(KPlay *P, const KInput *in);                                   /* one frame of 1/30 s */
void kplay_wait(KPlay *P);                                     /* one frame while the King speaks: only the pictures in the corners go on */
void kplay_drop(KPlay *P);                                     /* one frame of that bounce: the ball alone, the clock stands */
void kplay_options(KPlay *P);                                                  /* after a change of the options during a run */
void kplay_cam_cut(KPlay *P);                                                  /* the ball was put somewhere else: no movement in between */
void kplay_look(KPlay *P, int held /* 1: Royal Look, 2: Prince Look */, double x, double y, double z, double dt);  /* Royal Look, once a picture: the sticks (right and up are positive) and the distance (positive: farther) */
void kplay_look_mouse(KPlay *P, double dx, double dy, double wheel);           /* the same with the mouse: points, and notches away from the player */
void kplay_mark(KPlay *P);                                                     /* what the run counts for */
void kplay_end(KPlay *P);
#endif
