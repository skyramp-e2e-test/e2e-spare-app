# Store

One Express app (port 3000) with a cart API and a checkout page.

The new checkout page (`/checkout`) is behind a feature flag: it is served only when
`FEATURE_NEW_CHECKOUT=on`. Without it, `/checkout` answers 404.

```sh
docker compose up --build
```
