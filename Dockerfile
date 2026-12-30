# Website and order server packed as one program on one address.
# Runs on any host that accepts a Dockerfile (Railway, Render, Fly.io, a VPS).
# See DEPLOYMENT.md. Storage must be attached at /data or orders will be lost.

FROM node:24-slim AS website
WORKDIR /site
COPY aurelia-floral-react/package.json aurelia-floral-react/package-lock.json ./
RUN npm ci
COPY aurelia-floral-react/ ./
# 1 = show the "test site" banner and stay out of search engines. Only a real launch sets 0.
ARG TEST_SITE=1
RUN SITE_BASE=/ TEST_SITE="$TEST_SITE" npm run build

FROM node:24-slim
WORKDIR /app
COPY backend/package.json backend/package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts
COPY backend/*.js ./
COPY --from=website /site/dist ./site
ENV NODE_ENV=production \
    SITE_DIR=/app/site \
    DATABASE_PATH=/data/orders.db \
    UPLOADS_DIR=/data/uploads \
    BACKUP_DIR=/data/backups \
    TRUST_PROXY=1
CMD ["node", "server.js"]
