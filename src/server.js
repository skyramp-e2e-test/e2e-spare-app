const express = require('express');
const { Pool } = require('pg');

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const RATES_URL = process.env.RATES_URL;
const app = express();
app.use(express.json());

async function rate(currency) {
    const r = await fetch(RATES_URL + '/rates?base=USD&symbols=' + encodeURIComponent(currency), { signal: AbortSignal.timeout(5000) });
    if (!r.ok) throw new Error('rates service answered ' + r.status);
    return (await r.json()).rates[currency];
}

app.get('/health', (_req, res) => res.json({ status: 'ok' }));
app.get('/api/items', async (_req, res) => res.json({ items: (await pool.query('SELECT id, name, price_cents FROM products ORDER BY id')).rows }));
app.post('/api/items', async (req, res) => {
    const { name, priceCents } = req.body || {};
    if (!name) return res.status(400).json({ error: 'name is required' });
    res.status(201).json((await pool.query('INSERT INTO products (name, price_cents) VALUES ($1, $2) RETURNING id, name, price_cents', [name, priceCents || 0])).rows[0]);
});
// Prices in another currency come from the exchange-rates service.
app.get('/api/items/:id/price', async (req, res) => {
    const { rows } = await pool.query('SELECT price_cents FROM products WHERE id = $1', [req.params.id]);
    if (!rows.length) return res.status(404).json({ error: 'no such product' });
    const currency = String(req.query.currency || 'EUR').toUpperCase();
    if (!/^[A-Z]{3}$/.test(currency)) return res.status(400).json({ error: 'currency must be a three-letter code' });
    if (currency === 'USD') return res.json({ currency, price: rows[0].price_cents / 100, rate: 1 });
    try {
        const r = await rate(currency);
        res.json({ currency, price: Math.round(rows[0].price_cents * r) / 100, rate: r });
    } catch (e) {
        res.status(502).json({ error: 'exchange-rates service not reachable: ' + e.message });
    }
});

(async () => {
    await pool.query('CREATE TABLE IF NOT EXISTS products (id serial PRIMARY KEY, name text NOT NULL, price_cents integer NOT NULL DEFAULT 0)');
    const port = Number(process.env.PORT || 3000);
    app.listen(port, () => console.log('catalog API listening on ' + port + ', exchange rates from ' + RATES_URL));
})().catch((e) => { console.error('Startup error: ' + e.message); process.exit(1); });
