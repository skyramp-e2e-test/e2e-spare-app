# Catalog

Express API on PostgreSQL, a web page, and an outside exchange-rates service run by a partner
(`RATES_URL`, set in docker-compose.yml).

| Part | Where | Port |
| --- | --- | --- |
| API | `src/` | 3000 |
| Web | `web/` | 8080 |
| Database | PostgreSQL 16 | 5432 |
| Exchange rates | outside: `RATES_URL` | - |

- `GET /api/items/:id/price?currency=EUR`: price converted with the partner's rate

```sh
docker compose up --build
```
