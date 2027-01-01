# The Android version, built in a container:
#
#   docker build -f docker/android.Dockerfile --output dist .
#
# leaves dist/KatamariReAmore-android.apk and dist/android-debug.keystore. It downloads about 2 GB of Google's build tools the first time; building
# means that you accept their licenses (https://developer.android.com/studio/terms).
#
# KEEP android-debug.keystore. Every Android app is signed, and Android installs an update only when it is signed with the same key as what is there.
# The first build makes a key. Later ones find it in dist and use it again, so the new app goes over the old one and your save stays.

# Google's tools for building exist only for this kind of processor. A Mac with an M chip runs them too, only slower
FROM --platform=linux/amd64 eclipse-temurin:17-jdk-jammy AS build
RUN apt-get update && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends ca-certificates curl git unzip && rm -rf /var/lib/apt/lists/*

# Google's command line tools, and with them the parts that native/android/app/build.gradle asks for
ENV ANDROID_HOME=/android
ARG TOOLS=commandlinetools-linux-11076708_latest.zip
RUN mkdir -p $ANDROID_HOME/cmdline-tools && curl -fsSL -o /tools.zip "https://dl.google.com/android/repository/$TOOLS" && unzip -q /tools.zip -d $ANDROID_HOME/cmdline-tools && mv $ANDROID_HOME/cmdline-tools/cmdline-tools $ANDROID_HOME/cmdline-tools/latest && rm /tools.zip
RUN SM=$ANDROID_HOME/cmdline-tools/latest/bin/sdkmanager; yes | $SM --licenses > /dev/null; $SM --install "platforms;android-35" "build-tools;34.0.0" "ndk;28.2.13676358" "cmake;3.22.1" > /dev/null

# The same fixed versions as in .github/workflows/native.yml
ARG SDL_VERSION=release-3.4.8
ARG QUICKJS_COMMIT=664effea99bd2d0dcb22e7359e10c724dedf10f3
RUN git clone -q --depth 1 -b "$SDL_VERSION" https://github.com/libsdl-org/SDL /SDL \
  && git init -q /quickjs && cd /quickjs && git fetch -q --depth 1 https://github.com/quickjs-ng/quickjs "$QUICKJS_COMMIT" && git checkout -q FETCH_HEAD

COPY native /src/native
# The key of the last build, if there is one. The [t] and the * make both names patterns, and a pattern may match nothing. A plain name that is not
# there would stop the build, and the first time there is no dist at all (LICENSE is only there because COPY needs at least one file)
COPY LICENSE dis[t]/android-debug.keystore* /root/.android/
RUN cd /root/.android && if [ -f android-debug.keystore ]; then mv android-debug.keystore debug.keystore; else \
    keytool -genkeypair -keystore debug.keystore -storepass android -keypass android -alias androiddebugkey -keyalg RSA -keysize 2048 -validity 10950 -dname "CN=Android Debug,O=Android,C=US"; fi
# Gradle, the build program, fetches hundreds of small files. The cache keeps them for the next build: quicker, and the server does not turn us away
RUN --mount=type=cache,target=/root/.gradle bash /SDL/android-project/gradlew -p /src/native/android --console=plain --no-daemon -PSDL_DIR=/SDL -PQUICKJS_DIR=/quickjs assembleDebug \
  && mkdir /out && cp /src/native/android/app/build/outputs/apk/debug/app-debug.apk /out/KatamariReAmore-android.apk && cp /root/.android/debug.keystore /out/android-debug.keystore

FROM scratch
COPY --from=build /out/ /
