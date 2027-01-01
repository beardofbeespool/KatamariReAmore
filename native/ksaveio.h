/* The save as one file that both versions read: the JSON of saves.js, so progress can go between the browser, a computer, and a phone.
 * Everything here works on memory. main.c does the file windows, the reading, and the writing */
#ifndef KSAVEIO_H
#define KSAVEIO_H
#include "kfiles.h"
#include "ksave.h"
enum { KIO_BAD = 0, KIO_NEWER = -1, KIO_PROGRESS = 1, KIO_SETTINGS = 2 };
char *ksaveio_export(const KSave *V, KFiles *f);                         /* the text of the file, malloc'd; NULL when there is no memory. The names in the Collection come from the game's data */
int   ksaveio_import(KSave *V, KFiles *f, const char *text, size_t n);   /* adds a file to V, the better record of two stays. KIO_BAD: not a save, V is as it was. KIO_NEWER: from a newer version, the same. KIO_PROGRESS: added. KIO_SETTINGS: added, and V had no progress yet, so the settings came along */
#endif
