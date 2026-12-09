# syntax=docker/dockerfile:1

ARG NODE_VERSION=22

# ---- deps: install workspaces ----
FROM node:${NODE_VERSION}-slim AS deps

WORKDIR /app

COPY package.json package-lock.json ./
COPY apps/dristi-app/package.json apps/dristi-app/package.json
RUN npm ci

# ---- builder: build the Next.js app as a standalone server ----
FROM deps AS builder

COPY . .

# Public FasterFixes project ID, inlined into the client bundle at build time
# (same default as netlify.toml). Pass an empty value to build without the widget.
ARG NEXT_PUBLIC_FASTERFIXES_PROJECT_ID=proj_34da4857dae6d8831cbd098f
# Where screens get their data and who answers sign-in: `sandbox` (in the browser, demo
# data) or `api` (the backend). Both are baked in at build time. Empty means unset: data
# then defaults to api, and sign-in follows data. The published image
# (.github/workflows/docker-publish.yml) passes sandbox data with api sign-in until the
# features are connected, so that image shows demo data wherever it is deployed.
ARG NEXT_PUBLIC_DATA_SOURCE=
ARG NEXT_PUBLIC_AUTH_SOURCE=
# Our own image hosts (origins, comma- or space-separated) that the Content-Security-Policy
# lets images come from, such as where the CMS keeps page images. Baked in at build time;
# empty allows images from the app only. See docs/engineering/self-hosted-assets.md.
ARG CSP_IMAGE_ORIGINS=
ENV NEXT_PUBLIC_FASTERFIXES_PROJECT_ID=${NEXT_PUBLIC_FASTERFIXES_PROJECT_ID} \
    NEXT_PUBLIC_DATA_SOURCE=${NEXT_PUBLIC_DATA_SOURCE} \
    NEXT_PUBLIC_AUTH_SOURCE=${NEXT_PUBLIC_AUTH_SOURCE} \
    CSP_IMAGE_ORIGINS=${CSP_IMAGE_ORIGINS} \
    NEXT_OUTPUT=standalone \
    NEXT_TELEMETRY_DISABLED=1

RUN npm run build

# ---- runner: minimal runtime image ----
FROM node:${NODE_VERSION}-slim AS runner

ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0

# API_BASE_URL (the backend API root the /api/v1 proxy forwards to) is read at request
# time, so it is deliberately not baked in: one image serves every environment. Supply
# it at run:
#   docker run -e API_BASE_URL=https://be.dristi-dev.in/api/v1 -p 3000:3000 <image>
# Unset, /api/v1 answers 503 with a hint and the rest of the app works as before.
# FF_ALPHA_RELEASE (gates alpha-release features) is also read at request time: pass
# `-e FF_ALPHA_RELEASE=true` on the alpha deployment only; unset means off.
# NEXT_PUBLIC_* settings (data and sign-in source, app address) are the exception: they
# are fixed at build time; see apps/dristi-app/.env.example.

WORKDIR /app

# Standalone output keeps the monorepo layout: server.js lives under apps/dristi-app.
# Static assets and public/ (including the generated public/vendor runtime assets)
# are not part of the standalone tree and are copied alongside it.
COPY --from=builder --chown=node:node /app/apps/dristi-app/.next/standalone ./
COPY --from=builder --chown=node:node /app/apps/dristi-app/.next/static ./apps/dristi-app/.next/static
COPY --from=builder --chown=node:node /app/apps/dristi-app/public ./apps/dristi-app/public

ARG GIT_COMMIT_SHA=unknown
ENV GIT_COMMIT_SHA=${GIT_COMMIT_SHA}

USER node

EXPOSE 3000

CMD ["node", "apps/dristi-app/server.js"]
