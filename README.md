# Shop

Express API on PostgreSQL, a web page, and an outside inventory service.

| Part | Where | Port |
| --- | --- | --- |
| API | `src/` | 3000 |
| Web | `web/` | 8080 |
| Database | PostgreSQL 16 | 5432 |
| Inventory service | outside: `INVENTORY_URL` | - |

The API reads stock levels from the inventory service (`INVENTORY_URL`, set in docker-compose.yml).
`GET /health` returns 503 while the inventory service doesn't answer.

```sh
docker compose up --build
```
