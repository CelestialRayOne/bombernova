# The rating server alone (no packages to install). Build from the project folder:
#   docker build -f server/Dockerfile -t bombernova-rating .
FROM node:24-slim
WORKDIR /app
COPY server/package.json ./package.json
COPY server/*.ts server/
COPY src/net/rating.ts src/net/rating.ts
RUN mkdir -p data && chown node data
USER node
ENV PORT=8790 RATING_DB=/app/data/ratings.db
VOLUME /app/data
EXPOSE 8790
CMD ["node", "server/main.ts"]
