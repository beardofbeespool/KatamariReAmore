# The native Linux version, built in a container, so nothing has to be installed on your computer:
#
#   docker build -f docker/linux.Dockerfile --output dist .
#
# leaves dist/KatamariReAmore-linux-x86_64.tar.gz. --output copies what is in the last stage to that folder instead of keeping an image.
#
# Ubuntu 22.04 on purpose: a Linux program runs on systems as new as the one it was built on, or newer. So an older one reaches more computers.

FROM ubuntu:22.04 AS build
# What SDL needs to know about sound, windows, and gamepads. The program looks for them when it starts and uses what is there
RUN apt-get update && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends ca-certificates git cmake ninja-build gcc g++ pkg-config \
    libasound2-dev libpulse-dev libpipewire-0.3-dev libx11-dev libxext-dev libxrandr-dev libxcursor-dev libxfixes-dev libxi-dev libxss-dev libxtst-dev \
    libxkbcommon-dev libdrm-dev libgbm-dev libgl1-mesa-dev libgles2-mesa-dev libegl1-mesa-dev libdbus-1-dev libudev-dev libwayland-dev libdecor-0-dev \
  && rm -rf /var/lib/apt/lists/*

# SDL opens the window and talks to the hardware, QuickJS runs the importer. The same fixed versions as in .github/workflows/native.yml
ARG SDL_VERSION=release-3.4.8
ARG QUICKJS_COMMIT=664effea99bd2d0dcb22e7359e10c724dedf10f3
RUN git clone -q --depth 1 -b "$SDL_VERSION" https://github.com/libsdl-org/SDL /SDL \
  && git init -q /quickjs && cd /quickjs && git fetch -q --depth 1 https://github.com/quickjs-ng/quickjs "$QUICKJS_COMMIT" && git checkout -q FETCH_HEAD

COPY native /src/native
COPY LICENSE /src/LICENSE
RUN cmake -S /src/native -B /build -G Ninja -DSDL_DIR=/SDL -DQUICKJS_DIR=/quickjs && cmake --build /build
# One folder with the program and its fonts and pictures, packed
RUN strip /build/katamari && mkdir -p "/pack/Katamari Re-Amore" /out && cp -r /build/katamari /build/res /src/LICENSE "/pack/Katamari Re-Amore/" \
  && tar czf "/out/KatamariReAmore-linux-$(uname -m).tar.gz" -C /pack "Katamari Re-Amore"

FROM scratch
COPY --from=build /out/ /
