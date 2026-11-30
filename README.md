# Notes

Express API on PostgreSQL and a web page.

## Configuration

Settings live in `config/<profile>.json`. `APP_PROFILE` picks the profile (default: `default`).

| Profile | Database |
| --- | --- |
| `default` | the shared database at `notes-db.prod.internal` |
| `ci` | the local `db` service from docker-compose.yml |

```sh
docker compose up --build
```
