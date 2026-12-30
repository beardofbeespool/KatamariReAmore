/* Sound: the game's own CAF files from the pack (audio/NAME.caf), mixed to 44100 Hz stereo. Nothing here knows about the sound card: the host calls ksound_mix from its audio thread */
#ifndef KSOUND_H
#define KSOUND_H
#include <stddef.h>
#include <stdint.h>
#include "kplay.h"
typedef struct KSound KSound;
typedef struct KCaf KCaf;
KCaf *kcaf_open(unsigned char *buf, size_t len, double *rate, int *channels, size_t *frames, int16_t **out);   /* kcaf.c */
int kcaf_step(KCaf *K, size_t frames);
void kcaf_close(KCaf *K);
KSound *ksound_open(KFiles *f, void (*lock)(void *, int), void *arg);   /* lock(arg, 1) before and lock(arg, 0) after a change that the audio thread may see */
void ksound_close(KSound *A);                                          /* stop the audio thread first */
void ksound_mix(KSound *A, float *out, int frames);
void ksound_bgm(KSound *A, const char *stem);                          /* the intro (STEM_A) once, then the loop (STEM_B), or STEM alone; NULL stops the music */
void ksound_se(KSound *A, const char *name);
void ksound_talk(KSound *A, int on);                                     /* the King's voice (game_21), for as long as his text is being written */
void ksound_mute(KSound *A, int on);
void ksound_volume(KSound *A, int music, int effects);         /* the player's mix, 0 to 10 each */
void ksound_duck(KSound *A, int on);                           /* quieter music under the pause menu */
void ksound_start(KSound *A, const KPlay *P);                          /* a run begins: its music */
void ksound_stop_se(KSound *A);                                      /* every sound effect that still plays, not the music */
void ksound_scene(KSound *A);                                        /* a new scene: the same, but the click of the button just pressed plays on */
void ksound_tick(KSound *A);                                         /* once for every picture: unpacks a little more of a new track (about 1 ms) */
void ksound_step(KSound *A, const KPlay *P);                           /* after every kplay_step: the sounds of that frame */
#endif
