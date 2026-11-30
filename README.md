# Tasks (monorepo)

| Package | What | Port |
| --- | --- | --- |
| `packages/api` | Express API (in-memory) | 3000 |
| `packages/web` | Web page, forwards /api to the API | 8080 |
| `packages/admin` | Admin console (internal; needs the admin API's `ADMIN_UPSTREAM`) | 9090 |

```sh
docker compose up --build
```
