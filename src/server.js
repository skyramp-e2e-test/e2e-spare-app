const express = require('express');
const { Pool } = require('pg');

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const PAYMENTS_URL = process.env.PAYMENTS_URL;
const app = express();
app.use(express.json());

app.get('/health', (_req, res) => res.json({ status: 'ok' }));
app.get('/api/items', async (_req, res) => res.json({ items: (await pool.query('SELECT id, name, charge_id FROM orders ORDER BY id')).rows }));
app.post('/api/items', async (req, res) => {
    if (!req.body || !req.body.name) return res.status(400).json({ error: 'name is required' });
    res.status(201).json((await pool.query('INSERT INTO orders (name) VALUES ($1) RETURNING id, name', [req.body.name])).rows[0]);
});
app.post('/api/pay', async (req, res) => {
    const amount = Number(req.body && req.body.amount);
    if (!Number.isInteger(amount) || amount <= 0) return res.status(400).json({ error: 'amount must be a positive whole number of cents' });
    try {
        const r = await fetch(PAYMENTS_URL + '/charges', {
            method: 'POST',
            headers: { 'content-type': 'application/json', authorization: 'Bearer ' + (process.env.PAYMENTS_API_KEY || '') },
            body: JSON.stringify({ amount, currency: 'usd' }),
            signal: AbortSignal.timeout(5000),
        });
        const charge = await r.json();
        if (!r.ok) return res.status(502).json({ error: 'payment refused', status: r.status });
        res.status(201).json({ chargeId: charge.id, amount: charge.amount });
    } catch (e) {
        res.status(502).json({ error: 'payments provider not reachable: ' + e.message });
    }
});

(async () => {
    await pool.query('CREATE TABLE IF NOT EXISTS orders (id serial PRIMARY KEY, name text NOT NULL, charge_id text)');
    const port = Number(process.env.PORT || 3000);
    app.listen(port, () => console.log('checkout API listening on ' + port));
})().catch((e) => { console.error('Startup error: ' + e.message); process.exit(1); });
