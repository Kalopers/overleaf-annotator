ARG OVERLEAF_BASE_IMAGE=sharelatex/sharelatex:6.3.4
FROM ${OVERLEAF_BASE_IMAGE}

COPY patch-pug.mjs /tmp/patch-pug.mjs

RUN node /tmp/patch-pug.mjs \
    && rm -f /tmp/patch-pug.mjs \
    && cd /overleaf/services/web \
    && npm run precompile-pug
