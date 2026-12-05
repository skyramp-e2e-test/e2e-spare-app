const express = require('express');
const { Pool } = require('pg');

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
// The partner API's key and address come from the environment only (in CI: a repository secret and variable).
const PARTNER_API_KEY = process.env.PARTNER_API_KEY || '';
const PARTNER_API_URL = (process.env.PARTNER_API_URL || '').replace(/\/+$/, '');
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
        const r = await fetch(PARTNER_API_URL + '/v2/charges', {
            method: 'POST',
            headers: { 'content-type': 'application/json', authorization: 'Bearer ' + PARTNER_API_KEY },
            body: JSON.stringify({ amount, currency: 'usd' }),
            signal: AbortSignal.timeout(5000),
        });
        const charge = await r.json();
        if (!r.ok) return res.status(502).json({ error: 'payment refused', status: r.status });
        res.status(201).json({ chargeId: charge.id, amount: charge.amount });
    } catch (e) {
        res.status(502).json({ error: 'partner API not reachable: ' + e.message });
    }
});

async function checkPartner() {
    if (!/^ptk_[0-9a-f]{32}$/.test(PARTNER_API_KEY)) throw new Error('PARTNER_API_KEY is missing or not a partner key (ptk_ followed by 32 hex characters)');
    if (!/^https?:\/\//.test(PARTNER_API_URL)) throw new Error('PARTNER_API_URL is missing or not an http(s) address');
    let r;
    try { r = await fetch(PARTNER_API_URL + '/health', { signal: AbortSignal.timeout(5000) }); }
    catch (e) { throw new Error('PARTNER_API_URL does not answer: ' + e.message); }
    if (!r.ok) throw new Error('PARTNER_API_URL answered HTTP ' + r.status + ' on /health');
}

(async () => {
    await checkPartner();
    await pool.query('CREATE TABLE IF NOT EXISTS orders (id serial PRIMARY KEY, name text NOT NULL, charge_id text)');
    const port = Number(process.env.PORT || 3000);
    app.listen(port, () => console.log('checkout API listening on ' + port + ' (partner API reachable)'));
})().catch((e) => { console.error('Startup error: ' + e.message); process.exit(1); });
