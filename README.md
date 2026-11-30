# Sign-ins

Express API on PostgreSQL and a web page. The API keeps sessions in Redis when `REDIS_URL` is set
(see docker-compose.cache.yml), otherwise in memory.

```sh
docker compose up --build
docker compose -f docker-compose.yml -f docker-compose.cache.yml up --build   # with Redis
```
