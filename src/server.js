const express = require('express');
const cart = require('./cart');
const promo = require('./promo');
const orders = require('./checkout');
const shipping = require('./shipping');

const app = express();
app.use(express.json());

const view = (c) => {
    const subtotal = cart.subtotal(c);
    const discount = promo.discount(c, subtotal);
    return { id: c.id, items: cart.lines(c), promo: c.promo, subtotal, discount, total: subtotal - discount };
};
const withCart = (req, res) => {
    const c = cart.get(req.params.id);
    if (!c) res.status(404).json({ error: 'cart not found' });
    return c;
};
const send = (res, r, key, ok = 200) => (r.error ? res.status(r.status).json({ error: r.error }) : res.status(ok).json(r[key]));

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
app.patch('/api/carts/:id/items/:sku', (req, res) => {
    const c = withCart(req, res);
    if (!c) return;
    const r = cart.setQty(c, req.params.sku, Number(req.body && req.body.qty));
    if (r.error) return res.status(r.status).json({ error: r.error });
    res.json(view(c));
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
app.get('/api/carts/:id/shipping', async (req, res) => send(res, await shipping.quote(req.params.id, req.query.zip), 'quote'));

app.post('/api/checkout', async (req, res) => send(res, await orders.checkout(req.body && req.body.cartId), 'order', 201));
app.get('/api/orders', (req, res) => {
    const limit = req.query.limit === undefined ? 20 : Number(req.query.limit);
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) return res.status(400).json({ error: 'limit must be an integer from 1 to 100' });
    res.json({ orders: orders.list(limit) });
});
app.get('/api/orders/:id', (req, res) => {
    const o = orders.orders.find((x) => x.id === req.params.id);
    if (!o) return res.status(404).json({ error: 'order not found' });
    res.json(o);
});
app.post('/api/orders/:id/cancel', async (req, res) => send(res, await orders.cancel(req.params.id), 'order'));

const port = Number(process.env.PORT || 3000);
app.listen(port, () => console.log('shop API listening on ' + port));
