const express = require('express');
const { Pool } = require('pg');

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const INVENTORY_URL = process.env.INVENTORY_URL;
const app = express();
app.use(express.json());

async function inventory() {
    const r = await fetch(INVENTORY_URL, { signal: AbortSignal.timeout(5000), cache: 'no-store' });
    if (!r.ok) throw new Error('inventory service answered ' + r.status);
    return r.json();
}

app.get('/health', async (_req, res) => {
    try { await pool.query('SELECT 1'); } catch (e) { return res.status(503).json({ status: 'down', database: e.message }); }
    try { await inventory(); } catch (e) { return res.status(503).json({ status: 'down', inventory: 'not reachable: ' + e.message }); }
    res.json({ status: 'ok' });
});
app.get('/api/items', async (_req, res) => {
    const { rows } = await pool.query('SELECT id, name FROM items ORDER BY id');
    let stock = {};
    try { stock = (await inventory()).stock || {}; } catch (e) { return res.status(502).json({ error: 'inventory service not reachable: ' + e.message }); }
    res.json({ items: rows.map((i) => ({ ...i, inStock: stock[i.name] ?? 0 })) });
});
app.post('/api/items', async (req, res) => {
    if (!req.body || !req.body.name) return res.status(400).json({ error: 'name is required' });
    const { rows } = await pool.query('INSERT INTO items (name) VALUES ($1) RETURNING id, name', [req.body.name]);
    res.status(201).json(rows[0]);
});

(async () => {
    await pool.query('CREATE TABLE IF NOT EXISTS items (id serial PRIMARY KEY, name text NOT NULL)');
    const port = Number(process.env.PORT || 3000);
    app.listen(port, () => console.log('shop API listening on ' + port + ', inventory at ' + INVENTORY_URL));
})().catch((e) => { console.error('Startup error: ' + e.message); process.exit(1); });
