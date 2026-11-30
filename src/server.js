const express = require('express');
const { Pool } = require('pg');

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const app = express();
app.use(express.json());

app.get('/health', (_req, res) => res.json({ status: 'ok' }));
app.get('/api/items', async (_req, res) => {
    const { rows } = await pool.query('SELECT id, name, created_at FROM orders ORDER BY id');
    res.json({ items: rows });
});
app.post('/api/items', async (req, res) => {
    if (!req.body || !req.body.name) return res.status(400).json({ error: 'name is required' });
    const { rows } = await pool.query('INSERT INTO orders (name) VALUES ($1) RETURNING id, name, created_at', [req.body.name]);
    res.status(201).json(rows[0]);
});

async function start() {
    // The schema must already exist; the API does not create it.
    try {
        await pool.query('SELECT 1 FROM orders LIMIT 1');
    } catch (e) {
        console.error('Startup error: ' + e.message);
        console.error('The orders table is missing.');
        process.exit(1);
    }
    const port = Number(process.env.PORT || 3000);
    app.listen(port, () => console.log('orders API listening on ' + port));
}
start();
