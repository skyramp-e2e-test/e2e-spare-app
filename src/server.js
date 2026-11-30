const express = require('express');
const { Pool } = require('pg');

// APP_MODE=live uses the database. Anything else (the default) is demo mode:
// the API answers, accepts writes, but keeps nothing and lists a fixed sample.
const MODE = process.env.APP_MODE === 'live' ? 'live' : 'demo';
const pool = MODE === 'live' ? new Pool({ connectionString: process.env.DATABASE_URL }) : null;
const SAMPLE = [{ id: 1, name: 'Sample record A' }, { id: 2, name: 'Sample record B' }];
const app = express();
app.use(express.json());

app.get('/health', (_req, res) => res.json({ status: 'ok', mode: MODE }));
app.get('/api/items', async (_req, res) => {
    const items = MODE === 'live' ? (await pool.query('SELECT id, name, created_at FROM records ORDER BY created_at DESC, id DESC')).rows : SAMPLE;
    res.json({ items, count: items.length });
});
app.post('/api/items', async (req, res) => {
    if (!req.body || !req.body.name) return res.status(400).json({ error: 'name is required' });
    if (MODE !== 'live') return res.status(201).json({ id: 0, name: req.body.name });
    res.status(201).json((await pool.query('INSERT INTO records (name) VALUES ($1) RETURNING id, name, created_at', [req.body.name])).rows[0]);
});

(async () => {
    if (pool) await pool.query('CREATE TABLE IF NOT EXISTS records (id serial PRIMARY KEY, name text NOT NULL, created_at timestamptz NOT NULL DEFAULT now())');
    const port = Number(process.env.PORT || 3000);
    app.listen(port, () => console.log('records API listening on ' + port + ' in ' + MODE + ' mode'));
})().catch((e) => { console.error('Startup error: ' + e.message); process.exit(1); });
