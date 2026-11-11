FROM node:24-bookworm-slim
ENV NODE_ENV=production
WORKDIR /app
COPY package.json ./
COPY server ./server
RUN mkdir -p /data && chown -R node:node /app /data
USER node
ENV HOST=0.0.0.0 PORT=3001 STEAMRADAR_DB_PATH=/data/catalog.sqlite
EXPOSE 3001
VOLUME ["/data"]
CMD ["node", "server/main.mjs"]
