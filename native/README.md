# Native version

Windows, Mac, Linux, and Android, in C with SDL3 and OpenGL ES 2. There are no game files in this folder. The first time you start it, the program asks for your decrypted IPA and builds its data (`katamari.kpk`) in about 20 seconds.

## Build

```
cmake -S native -B build -DCMAKE_PREFIX_PATH=<SDL3> -DQUICKJS_DIR=<QuickJS-ng source>
cmake --build build
```

With `-DSDL_DIR=<SDL source folder>` SDL is built into the program. Keep the `res` folder next to it.

`katamari <pack or folder> S001 1` starts a stage right away. Modes: 0 Story, 1 Time Attack, 2 Exact Size, 3 Eternal.

`katamari --export-save <file>` and `--import-save <file>` write the save to a file or add one to it, without a window. The same is in the options under Save Data.

To build for Linux or Android without installing anything but Docker, see [docker/README.md](../docker/README.md).

GitHub Actions builds all four platforms after every change (`native.yml`). The builds are under Artifacts on the page of a run.

## Files

- `main.c`: window, keyboard, mouse, gamepad, touch, and the frame loop. `ktouch.c`: the touch stick and buttons
- `kui.c`, `kpause.inc`: menus, results, options, and pause. `ktext.c`: text drawing. `kstr.c`, `klang.h`: texts. `ksave.c`: records and settings. `ksaveio.c`: the save as a file, the same one as the web version's (`saves.js`)
- `kdraw.c`: the 3D scene. `khud.c`, `kfx.c`: HUD and effects
- `kplay.c`: one run of a stage: start, camera, and clock. `sim/`: rules and physics, the same as `sim.js`
- `kextra.c`, `kpac.c`, `rules/`: the extra stages
- `ksound.c`, `kcaf.c`: sound
- `kfiles.c`, `kjson.c`, `kpack.c`: reading the data
- `kimport.c`, `kimport_js.h`: the importer. It runs the web version's importer in QuickJS-ng. `kdat.c`, `kimg.c`, and `kmdl.c` read the app's own files
- `res/`: fonts and artwork, see `LICENSES.txt`
- `android/`: the Android app

## Tests

- `node sim/check_sim.js`: the simulation gives the same numbers as `sim.js`, bit for bit
- `desktop_check.sh <program>`: the import screen and three stages against stored pictures
- `node ../tests/native_saves.js <program>`: save files go between this version and the web version and lose nothing. Needs no game files
- `../tests/native_import.js`: the import against the web version's
