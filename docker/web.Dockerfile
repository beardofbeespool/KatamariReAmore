# The browser version as a small web server. Used by compose.yaml: docker compose up -d
#
# Two stages. The first has Node and puts the release together, the second has only the web server and the finished files.
# No game files are in the image: every player adds their own IPA in the browser, and it stays there.

FROM node:22-alpine AS build
WORKDIR /src
COPY . .
# The same step that makes the public release: picks the files that belong to the program and adds offline play
RUN node tools/make_release.js /site && rm -f /site/serve.py /site/serve.bat

FROM caddy:2-alpine
COPY docker/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /site /srv
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s CMD wget -q -O /dev/null http://127.0.0.1/play.html || exit 1
