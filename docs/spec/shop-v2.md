# Shop v2: requirements

Prices are in cents. All data is in memory (test data).

## R1. Quantity pricing

- A cart line of 5 to 9 units gets 10 % off every unit of that line; 10 units or more get 20 % off every unit.
  Fewer than 5 units: no quantity discount.
- A line's total is unit price × quantity × (100 − discount %) / 100, rounded to the cent.
  Examples: 5 mugs (1200 each) = 5400; 9 caps (1800) = 14580; 10 T-shirts (2500) = 20000; 4 mugs = 4800.
- Each cart line shows `unitPrice`, `discountPercent` and `lineTotal`; the cart's `subtotal` is the sum of the line
  totals, and a promo code (SAVE10, FIVEOFF) applies to that subtotal.
- An order placed by checkout keeps the same lines, subtotal, discount and total as the cart had.

## R2. Shipping quotes

- `GET /api/carts/:id/shipping?zip=12345` answers 200 with `{cartId, zip, grams, carrier, cents}` from the carrier's
  quote service (`shipping/`, port 4100): 499 plus 100 for each started 500 g of the cart's weight
  (mug 350 g, T-shirt 200 g, cap 150 g).
- A zip that is not 5 digits gets 400; an empty cart 400; an unknown cart 404.
- If the quote service can't be reached, the API answers 503 `{"error": "shipping quotes are unavailable"}`.
- The quote service needs the carrier's API key, `CARRIER_API_KEY` (a secret the carrier issues: `cak_` + 32 hex), and
  checks it with the carrier when it starts; without a key the carrier accepts, it does not start.

## R3. Changing a line's quantity

- `PATCH /api/carts/:id/items/:sku` with `{"qty": n}` sets that line's quantity; n must be an integer from 1 to 50
  (otherwise 400). A sku that is not in the cart gets 404. The answer is the cart, with prices worked out again (R1).
- Adding items can't take one line past 50 units either (400).

## R4. Order history

- `GET /api/orders` answers `{"orders": [...]}`, newest first, at most `limit` orders (default 20).
- `limit` must be an integer from 1 to 100; anything else gets 400.
- Every order has `status` (`placed` or `cancelled`) and `createdAt`.

## R5. Cancelling an order

- `POST /api/orders/:id/cancel` cancels a placed order: its `status` becomes `cancelled` and each line's units go
  back to the inventory service (`POST /stock/:sku/release`), so `GET /stock/:sku` shows them available again.
- Cancelling an order twice gets 409; an unknown order 404.
- The inventory service lists all stock at `GET /stock` as `{"stock": [{sku, available}]}`.

## R6. Abandoned carts

- A cart that nobody has changed for 24 hours is deleted by an hourly sweep; after that, `GET /api/carts/:id`
  answers 404. Any change to the cart (adding, changing or removing items, a promo code) starts the 24 hours again.

## R7. Receipts by email

- When an order is placed, the customer gets a receipt by email through the company's mail relay: order id, lines,
  total. **Not built in this change**: the mail relay isn't part of this repository, and the receipt is planned for
  the next release. Nothing in the API sends mail yet.
