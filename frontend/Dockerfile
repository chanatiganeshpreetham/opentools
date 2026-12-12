FROM node:24-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci
COPY . .
# Public origin for sitemap.xml, canonical and Open Graph URLs (for example https://tools.example.com). Optional: when
# empty the build writes robots.txt without a Sitemap line and no sitemap.xml. docker-compose passes it from SITE_URL.
ARG SITE_URL=
ENV SITE_URL=$SITE_URL
# The image build skips `tsc -b`: CI already type-checks (npm run typecheck) and on a small shared host it
# dominated the build time. Vite still transpiles and bundles everything.
RUN npm run build:image

FROM nginxinc/nginx-unprivileged:stable-alpine
COPY nginx/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 8080
HEALTHCHECK --interval=15s --timeout=3s --retries=3 \
  CMD wget -qO- http://127.0.0.1:8080/api/v1/health || exit 1
