#ifndef KUP_H
#define KUP_H
unsigned char *kup_enlarge(const unsigned char *rgba, int w, int h, int times, int soft);   /* times: up to 4. NULL without memory. free() it. soft: for the sky */
#endif
