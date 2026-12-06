# Shop

A small shop: an API with carts, promo codes and checkout, and an inventory service that holds stock levels.

| Service | Where | Port |
| --- | --- | --- |
| API | `src/` | 3000 |
| Inventory | `inventory/` | 4000 |
| Shipping quotes (the carrier's; only with `--profile carrier` and the carrier's key in `CARRIER_API_KEY`) | `shipping/` | 4100 |

```sh
docker compose up --build
```

API (data is in memory; prices in cents):

- `GET /health`
- `POST /api/carts`, `GET /api/carts/:id`
- `POST /api/carts/:id/items` (`{"sku": "MUG-1", "qty": 2}`), `PATCH /api/carts/:id/items/:sku` (`{"qty": 5}`), `DELETE /api/carts/:id/items/:sku`
- `GET /api/carts/:id/shipping?zip=12345`: a quote from the carrier's service
- `POST /api/carts/:id/promo` (`{"code": "SAVE10"}`): one promo code per cart; codes `SAVE10` (10 % off) and `FIVEOFF` (500 off)
- `POST /api/checkout` (`{"cartId": "1"}`): reserves stock in the inventory service, then places the order
- `GET /api/orders?limit=20`, `GET /api/orders/:id`, `POST /api/orders/:id/cancel`

Unit tests (carts and promo codes, no server needed): `npm install && npm test`.

Inventory: `GET /health`, `GET /stock`, `GET /stock/:sku`, `POST /stock/:sku/reserve` and `POST /stock/:sku/release` (`{"qty": 1}`).

Requirements: `docs/spec/shop-v2.md`.
