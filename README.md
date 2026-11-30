# Records

Express API on PostgreSQL and a web page.

The API has two modes, set by `APP_MODE`:

- `demo` (default): answers every call but keeps nothing; lists two sample records.
- `live`: saves and lists records in PostgreSQL (`DATABASE_URL`).

```sh
docker compose up --build
```
