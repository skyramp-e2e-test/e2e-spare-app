const express = require('express');

// Products, prices in cents, and stock levels, in memory (test data).
const products = {
    'MUG-1': { name: 'Mug', price: 1200 },
    'TEE-1': { name: 'T-shirt', price: 2500 },
    'CAP-1': { name: 'Cap', price: 1800 },
};
const stock = { 'MUG-1': 25, 'TEE-1': 10, 'CAP-1': 0 };
const app = express();
app.use(express.json());

app.get('/health', (_req, res) => res.json({ status: 'ok' }));
app.get('/products', (_req, res) => res.json({ products }));
app.get('/stock/:sku', (req, res) => {
    if (!(req.params.sku in stock)) return res.status(404).json({ error: 'unknown sku' });
    res.json({ sku: req.params.sku, available: stock[req.params.sku] });
});
app.post('/stock/:sku/reserve', (req, res) => {
    const qty = Number(req.body && req.body.qty);
    if (!(req.params.sku in stock)) return res.status(404).json({ error: 'unknown sku' });
    if (!Number.isInteger(qty) || qty < 1) return res.status(400).json({ error: 'qty must be a positive integer' });
    if (stock[req.params.sku] < qty) return res.status(409).json({ error: 'not enough stock', available: stock[req.params.sku] });
    stock[req.params.sku] -= qty;
    res.json({ sku: req.params.sku, reserved: qty, available: stock[req.params.sku] });
});

const port = Number(process.env.PORT || 4000);
app.listen(port, () => console.log('inventory listening on ' + port));
