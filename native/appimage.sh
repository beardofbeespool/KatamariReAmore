#!/bin/bash
# The Linux version as one file that runs without unpacking or installing:  bash native/appimage.sh <build folder> <where to>
#
# An AppImage is two things in one file: a small starter program, and behind it a compressed folder. Started, it opens the folder and runs the AppRun in it.
# Needs mksquashfs (package squashfs-tools) and curl. RUNTIME=<file> takes the starter from there instead of fetching it.
set -e
BUILD="$(cd "$1" && pwd)"; mkdir -p "$2"; OUT="$(cd "$2" && pwd)"; HERE="$(cd "$(dirname "$0")" && pwd)"; ARCH="$(uname -m)"; T="$(mktemp -d)"; trap 'rm -rf "$T"' EXIT

# The starter: a fixed version, and the checksum says that it is the file this was tested with
VERSION=20251108
case "$ARCH" in
  x86_64) SUM=2fca8b443c92510f1483a883f60061ad09b46b978b2631c807cd873a47ec260d;;
  aarch64) SUM=00cbdfcf917cc6c0ff6d3347d59e0ca1f7f45a6df1a428a0d6d8a78664d87444;;
  *) echo "There is no AppImage starter for $ARCH here"; exit 1;;
esac
if [ -n "$RUNTIME" ]; then cp "$RUNTIME" "$T/runtime"; else curl -fsSL --retry 3 -o "$T/runtime" "https://github.com/AppImage/type2-runtime/releases/download/$VERSION/runtime-$ARCH"; fi
echo "$SUM  $T/runtime" | sha256sum -c --quiet

# The folder. The program looks for res beside itself, and AppRun points to the program
A="$T/AppDir"; mkdir -p "$A/usr/bin"; cp "$BUILD/katamari" "$A/usr/bin/"; strip "$A/usr/bin/katamari"; cp -r "$BUILD/res" "$A/usr/bin/"; [ -f "$HERE/../LICENSE" ] && cp "$HERE/../LICENSE" "$A/"
ln -s usr/bin/katamari "$A/AppRun"
# Name and picture, for programs that put AppImages into the start menu
cp "$HERE/res/icon.png" "$A/katamari-re-amore.png"; ln -s katamari-re-amore.png "$A/.DirIcon"
cat > "$A/katamari-re-amore.desktop" <<'D'
[Desktop Entry]
Type=Application
Name=Katamari Re-Amore
Comment=A fan port of Katamari Amore. You need your own copy of the game
Exec=katamari
Icon=katamari-re-amore
Categories=Game;
StartupWMClass=katamari
Terminal=false
D

mksquashfs "$A" "$T/folder" -root-owned -noappend -comp zstd -quiet -no-progress
F="$OUT/KatamariReAmore-$ARCH.AppImage"; cat "$T/runtime" "$T/folder" > "$F"; chmod 755 "$F"; ls -l "$F"
