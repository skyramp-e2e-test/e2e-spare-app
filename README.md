# Checkout

Express API on PostgreSQL and a web page. Payments go to the PayGate provider (`PAYMENTS_URL`, default `https://api.paygate-live.example/v2`).

```sh
docker compose up --build                                               # real provider
docker compose -f docker-compose.yml -f docker-compose.stub.yml up --build   # local payments stub
```

`docker-compose.stub.yml` adds `payments-stub` (folder `stub/`) and points `PAYMENTS_URL` at it.
PayGate needs an API key (`PAYMENTS_API_KEY`); the stub accepts any value.

- `POST /api/pay` `{"amount": 1250}` → the provider's charge id
- `GET /api/items`, `POST /api/items`: saved orders
