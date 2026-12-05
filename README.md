# Orders

Express API on PostgreSQL. Every page except `/health` and `/login` needs a signed-in user, and the lists stay empty
until the database is seeded.

```sh
docker compose up --build -d
scripts/seed.sh   # after the database is up: products, orders, and the test user
```

`scripts/seed.sh` creates the test user from `SEED_USER` and `SEED_PASSWORD`, read from the environment; no user or
password is stored in this repository. The API itself reads neither.

- `GET /health`
- `POST /login` `{"username": "...", "password": "..."}` → a `session` cookie (or use the returned token as `Authorization: Bearer <token>`)
- `GET /me`, `GET /products`, `GET /orders`: 401 without a session
- `POST /logout`
