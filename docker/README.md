# Running and building with Docker

Docker runs programs in **containers**: small, closed-off boxes that bring everything a program needs. You install Docker once, and nothing else has to go on your computer. A few words that come up below:

- **Image**: the finished, packed box. It never changes.
- **Container**: an image that is running. You can delete it and start a new one from the same image at any time.
- **Dockerfile**: the recipe for an image.
- **Compose** (`compose.yaml`): a file that says which containers to start and with which settings, so one short command does it all.

There are three recipes here:

| Recipe | What you get |
|---|---|
| `web.Dockerfile` | The browser version on a small web server. Compose uses this one |
| `linux.Dockerfile` | The native Linux program, as an AppImage |
| `android.Dockerfile` | The Android app (APK) |

None of them contains game files. You bring your own decrypted IPA, as the [main README](../README.md#setup) explains.

## Play in the browser

1. **Start it.** In the folder of this project:

   ```bash
   docker compose up -d
   ```

   Compose reads `compose.yaml`, builds the image (only the first time), and starts the container. `-d` means "detached": it goes on in the background and you get your terminal back.

2. **Open http://localhost:8080.** `localhost` is your own computer, and 8080 is the *port*, the door on your computer that leads into the container.

3. **Drop your IPA on the page.** Your browser takes the game apart and keeps the result. The container never sees it: it only hands out the program, like any web page.

To stop it:

```bash
docker compose down
```

After a `git pull`, build the image again so it has the new files:

```bash
docker compose up -d --build
```

If port 8080 is taken, make a file named `.env` next to `compose.yaml` with the line `HTTP_PORT=9000`, and use that number instead.

### Where is my save?

**In your browser, not in the container.** That has two sides:

- You can delete and rebuild the container as often as you like. Your save is not touched.
- A browser keeps separate data for every *address*. `http://localhost:8080` and `http://192.168.1.20:8080` are the same container, but two addresses, so two saves. Another browser or another device has its own, too. Clearing the browser's site data deletes it.

That is what the export is for, see [Save data](#save-data).

### From a phone on the same Wi-Fi

`localhost` always means "this device", so a phone needs your computer's address in the network, such as `192.168.1.20` (`hostname -I` on Linux, `ipconfig` on Windows).

**The simple way** is `http://192.168.1.20:8080`. The game runs, but browsers hold some things back on plain `http` pages: installing it as an app, offline play, and in some browsers gamepads.

**The full way** is `https`:

1. Put your computer's address into `.env`, because the certificate is made for exactly that address:

   ```
   LAN_HOST=192.168.1.20
   ```

2. Run `docker compose up -d` again. It sees the change and restarts the container.

3. Open `https://192.168.1.20:8443`. The browser warns you. That is expected: a *certificate* proves who a website is, and your computer signed this one itself, so nobody else vouches for it. You can go on past the warning to play.

4. For offline play and installing, the phone has to trust your certificate. Copy it out of the container, send it to the phone, and install it there as a CA certificate (on Android under Settings, search for "CA certificate"):

   ```bash
   docker compose cp web:/data/caddy/pki/authorities/local/root.crt .
   ```

   Only do this on your own devices. Whoever has the key inside that container could pretend to be other websites to a device that trusts it. Or skip all of this and use the Android app.

## Save data

In the game: **Options > Save Data**. In the browser there is also a link on the import page, or open http://localhost:8080/saves.html.

- **Export save** writes one file, such as `katamari-save-2027-01-31.json`, with your records, unlocked stages, Collection, achievements, and settings. It is plain text, so you can open it and look.
- **Import save** adds such a file to the save you have. Of two records the better one stays, and nothing you unlocked or collected is taken away. So you can import in both directions without thinking about which one is newer.
- Settings come along only on a device without progress. In the browser you can also choose.

The browser, Linux, and Android versions all use the same file. The one thing that stays behind between the browser and the others is a changed key layout, because browsers and SDL name keys differently.

On Linux it also works from a terminal, for example for a nightly backup:

```bash
./KatamariReAmore-x86_64.AppImage --export-save ~/katamari-save.json
```

```bash
./KatamariReAmore-x86_64.AppImage --import-save ~/katamari-save.json
```

## The Linux version

It is an **AppImage**: the whole program in one file, which runs on nearly every desktop Linux without installing anything.

1. Download `KatamariReAmore-x86_64.AppImage` from the [Releases page](https://github.com/beardofbeespool/KatamariReAmore/releases), or build it yourself, see below.

2. Allow it to run. Linux does not start a downloaded file until you say that it is a program. In most file managers: right-click, Properties, "Executable" or "Allow running as a program". Or in a terminal:

   ```bash
   chmod +x KatamariReAmore-x86_64.AppImage
   ```

3. Double-click it, and choose your IPA the first time.

It needs a system about as new as Ubuntu 22.04, Debian 12, Fedora 36, or SteamOS 3. To remove it, delete the file.

**If it says something about FUSE:** an AppImage opens itself like a USB stick, and FUSE is the part of Linux that does this. Without it, the program can unpack itself for each start instead:

```bash
./KatamariReAmore-x86_64.AppImage --appimage-extract-and-run
```

Its data is in `~/.local/share/KatamariReAmore/`, not in the AppImage, so you can replace the file with a newer one at any time: `katamari.kpk` is the game built from your IPA, `save.txt` is your save.

**Controller:** plug it in or pair it, and it works, also while the game is running. With several connected, the one you press a button on counts. If nothing happens, ask Linux which controllers it sees:

```bash
grep . /sys/class/input/js*/device/name
```

If yours is not in the list, Linux does not know it yet, and no game can use it: try another cable or pair it again. If it is there, the problem is in the game.

### Build it yourself

```bash
docker build -f docker/linux.Dockerfile --output dist .
```

`-f` picks the recipe, `--output dist` puts the result into the folder `dist` instead of keeping an image, and the dot at the end means "use the files of this folder". The last step, [native/appimage.sh](../native/appimage.sh), packs the program and its fonts and pictures into the one file.

## The Android version

Download `KatamariReAmore-android.apk` from the [Releases page](https://github.com/beardofbeespool/KatamariReAmore/releases) on your phone and open it. Android asks if you want to allow apps from this source, because it does not come from the Play Store. Put your IPA on the phone as well: the app asks for it the first time, and after that the IPA can go.

### Build it yourself

```bash
docker build -f docker/android.Dockerfile --output dist .
```

The first time this downloads about 2 GB of Google's tools and takes a while. Docker remembers finished steps, so the next build only does what changed. You get two files in `dist`:

- **`KatamariReAmore-android.apk`**: the app. Copy it to your phone and open it.
- **`android-debug.keystore`**: the key the app was signed with. **Keep it.** Android only installs an update over an app when both have the same signature. The next build finds the key in `dist` and uses it again. Without it you would have to uninstall the app first, and that deletes your save.

The app from the Releases page, one you build without that key, and the ones that GitHub Actions builds for every change have different keys. **Export your save before you go from one of them to another**, because you have to uninstall the old one.

## Put a new version on the Releases page

GitHub builds all three versions and publishes them, with [.github/workflows/release.yml](../.github/workflows/release.yml). A *workflow* is a list of steps that GitHub runs on its own computers.

### Once: give GitHub your Android key

Each release has to be signed with the same key, or the new app does not go over the old one. The key must not be in the repo, where everyone could read it. A **secret** is the place for it: GitHub stores it encrypted, gives it only to this repo's workflows, and never shows it again.

1. Turn the key into text, because a secret is a text field. `base64` writes any file as plain letters and digits:

   ```bash
   base64 -w0 dist/android-debug.keystore
   ```

2. On GitHub: **Settings > Secrets and variables > Actions > New repository secret**. The name is `ANDROID_KEYSTORE`, the value is that text.

Keep the file as well. You cannot get it back out of GitHub.

### For each version

1. Write what is new at the top of [release/changes.md](../release/changes.md), under a heading such as `## v1.2.0`. It becomes the text of the release. Without it the release only has the general text from [release/notes.md](../release/notes.md).
2. On GitHub: **Actions > Release > Run workflow**. Type the version, such as `v1.2.0`, and start it.
3. After some minutes the release is on the Releases page with its three files. If a step fails, nothing is published.
