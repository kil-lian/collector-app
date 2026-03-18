FROM node:22-alpine AS builder
WORKDIR /usr/src/app
COPY package*.json ./

# Réduit le bruit pendant l'installation (dépréciations, audit, fund)
ENV NPM_CONFIG_LOGLEVEL=error
RUN npm ci --no-audit --no-fund

COPY . .
RUN npm run build

FROM node:22-alpine
WORKDIR /usr/src/app

ENV NODE_ENV=production
ENV NPM_CONFIG_LOGLEVEL=error
COPY package*.json ./
RUN npm ci --omit=dev --no-audit --no-fund

COPY --from=builder /usr/src/app/dist ./dist
EXPOSE 3004
CMD ["npm", "run", "start:prod"]
