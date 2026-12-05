# Shop

A small shop: an API with carts, promo codes and checkout, and an inventory service that holds stock levels.

| Service | Where | Port |
| --- | --- | --- |
| API | `src/` | 3000 |
| Inventory | `inventory/` | 4000 |

```sh
docker compose up --build
```

API (data is in memory; prices in cents):

- `GET /health`
- `POST /api/carts`, `GET /api/carts/:id`
- `POST /api/carts/:id/items` (`{"sku": "MUG-1", "qty": 2}`), `DELETE /api/carts/:id/items/:sku`
- `PATCH /api/carts/:id/items/:sku` (`{"qty": 3}`): sets an item's quantity; 0 removes it. At most 10 of one item per cart
- `POST /api/carts/:id/promo` (`{"code": "SAVE10"}`): one promo code per cart; codes `SAVE10` (10 % off) and `FIVEOFF` (500 off)
- `POST /api/checkout` (`{"cartId": "1"}`): reserves stock in the inventory service, then places the order
- `GET /api/orders/:id`

Inventory: `GET /health`, `GET /stock/:sku`, `POST /stock/:sku/reserve` (`{"qty": 1}`).
