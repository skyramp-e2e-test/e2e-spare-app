# Checkout

Express API on PostgreSQL and a web page. Payments go to a partner API; `partner-sandbox/` is the partner's test server (port 4500).

```sh
docker compose up --build
```

The API needs two settings from the environment; neither is in this repository:

| Name | What |
| --- | --- |
| `PARTNER_API_KEY` | the partner key: `ptk_` followed by 32 hex characters (secret) |
| `PARTNER_API_URL` | the partner test server's address, e.g. the sandbox service in docker-compose.yml |

The API refuses to start when the key is missing or not in that format, or when `PARTNER_API_URL` doesn't answer on `/health`.

- `POST /api/pay` `{"amount": 1250}` → the partner's charge id
- `GET /api/items`, `POST /api/items`: saved orders
