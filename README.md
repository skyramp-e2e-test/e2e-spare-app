# Orders

A small orders app: an Express API on PostgreSQL and a web page.

| Part | Folder | Port |
| --- | --- | --- |
| API | `src/` | 3000 |
| Web | `web/` | 8080 |
| Database | PostgreSQL 16 | 5432 |

## Run it

```sh
docker compose up --build
```

Open http://localhost:8080.

## API

- `GET /api/items`: list orders
- `POST /api/items` `{"name": "..."}`: add an order (201; 400 without a name)
- `GET /health`: 200 when the API is up
