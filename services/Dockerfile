# syntax=docker/dockerfile:1.29.0@sha256:572cebbc2b15e6f84c077742952674889cb63cd5e9b80abdffcbe587b6f19183
# One recipe for every service and the gateway: they are built and started the same
# way. From the repository root:
#   docker build -f services/Dockerfile --build-arg SERVICE=product -t nexacommerce/product .
ARG NODE=node:22.24.0-alpine3.25@sha256:83d923b3c7447fd998cbada9d918d67f64efc7375a104f4ce681f0e8cd496400

FROM ${NODE} AS manifests
WORKDIR /app
COPY package.json package-lock.json ./
COPY --parents packages/*/package.json services/*/package.json ./

# Compiles all of them once. The images share this, whichever is built.
FROM manifests AS build
# No package gets to run its own install script.
RUN --mount=type=cache,target=/root/.npm npm ci --ignore-scripts --no-audit --no-fund
COPY tsconfig.base.json ./
COPY packages packages
COPY services services
RUN npm run build && rm packages/service-kit/dist/testing.js && find packages/*/dist -name '*.d.ts' -delete

# What one service needs to run, and nothing to build or test it with.
FROM manifests AS parts
ARG SERVICE
RUN --mount=type=cache,target=/root/.npm \
    npm ci --omit=dev --ignore-scripts --no-audit --no-fund -w "services/${SERVICE:?Say which one: --build-arg SERVICE=product}"
COPY --from=build /app/packages /built/packages
COPY --from=build /app/services /built/services
RUN mkdir -p "/out/services/$SERVICE" /out/packages/service-kit && \
    cp -a package.json node_modules /out/ && \
    find packages/service-kit "services/$SERVICE" -maxdepth 1 -name node_modules -exec cp -a --parents {} /out/ \; && \
    cp -a /built/packages/service-kit/package.json /built/packages/service-kit/dist /out/packages/service-kit/ && \
    cd "/built/services/$SERVICE" && \
    for part in package.json openapi.json dist migrations; do [ ! -e "$part" ] || cp -a "$part" "/out/services/$SERVICE/"; done

FROM ${NODE}
# Fixes that are newer than the base image. Nothing is installed in a running
# container, so what could do that goes.
RUN apk upgrade --no-cache && \
    rm -rf /usr/local/lib/node_modules /opt/yarn* /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /usr/local/bin/yarn*
ARG SERVICE
COPY --from=parts /out /app
WORKDIR /app/services/${SERVICE}
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8080
EXPOSE 8080
# The number, not the name "node": a platform can check it isn't root.
USER 1000:1000
HEALTHCHECK --interval=10s --timeout=3s --start-period=30s --start-interval=1s \
    CMD wget -q -O /dev/null "http://127.0.0.1:$PORT/health/ready"
# Node itself gets the stop signal, without a shell in between.
CMD ["node", "dist/server.js"]
