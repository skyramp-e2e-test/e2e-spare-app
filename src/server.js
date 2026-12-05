const express = require('express');
const { load } = require('./catalog');
const cart = require('./cart');
const promo = require('./promo');
const { checkout, orders } = require('./checkout');

const app = express();
app.use(express.json());

const view = (c) => {
    const subtotal = cart.subtotal(c);
    const discount = promo.discount(c, subtotal);
    return { ...c, subtotal, discount, total: subtotal - discount };
};
const withCart = (req, res) => {
    const c = cart.get(req.params.id);
    if (!c) res.status(404).json({ error: 'cart not found' });
    return c;
};

app.get('/health', (_req, res) => res.json({ status: 'ok' }));

app.post('/api/carts', (_req, res) => res.status(201).json(view(cart.create())));
app.get('/api/carts/:id', (req, res) => {
    const c = withCart(req, res);
    if (c) res.json(view(c));
});
app.post('/api/carts/:id/items', (req, res) => {
    const c = withCart(req, res);
    if (!c) return;
    const r = cart.addItem(c, req.body && req.body.sku, Number(req.body && req.body.qty));
    if (r.error) return res.status(r.status).json({ error: r.error });
    res.status(201).json(view(c));
});
app.delete('/api/carts/:id/items/:sku', (req, res) => {
    const c = withCart(req, res);
    if (!c) return;
    if (!cart.removeItem(c, req.params.sku)) return res.status(404).json({ error: 'item not in cart' });
    res.json(view(c));
});
app.post('/api/carts/:id/promo', (req, res) => {
    const c = withCart(req, res);
    if (!c) return;
    const r = promo.apply(c, req.body && req.body.code);
    if (r.error) return res.status(r.status).json({ error: r.error });
    res.json(view(c));
});

app.post('/api/checkout', async (req, res) => {
    const r = await checkout(req.body && req.body.cartId);
    if (r.error) return res.status(r.status).json({ error: r.error });
    res.status(201).json(r.order);
});
app.get('/api/orders/:id', (req, res) => {
    const o = orders.find((x) => x.id === req.params.id);
    if (!o) return res.status(404).json({ error: 'order not found' });
    res.json(o);
});

// The API needs the price list from the inventory service before it can serve carts: start inventory first.
const port = Number(process.env.PORT || 3000);
load().then(
    (n) => app.listen(port, () => console.log(`shop API listening on ${port} (${n} products)`)),
    (e) => {
        console.error(`cannot load products from the inventory service (${e.message}); start inventory before the API`);
        process.exit(1);
    },
);
