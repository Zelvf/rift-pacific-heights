FROM node:24-bookworm-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci && mkdir .vault && chown node .vault
COPY . .
RUN npm run build
USER node
ENV HOST=0.0.0.0 PORT=4173
VOLUME ["/app/.vault"]
EXPOSE 4173
HEALTHCHECK CMD node -e "fetch('http://127.0.0.1:4173/health').then(r=>process.exit(r.ok?0:1))"
CMD ["node","server.mjs"]
