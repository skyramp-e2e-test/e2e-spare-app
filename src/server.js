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

const crypto = require('crypto');
const RELEASE = '2026.11';
// Written by the release's migration run; only its digest is kept here.
const STAMP_SHA256 = '03d4758b7776f151d768a3a6bf3605e913a4225da287135a2bbff8c076e7bacb';

async function start() {
    try {
        await pool.query('SELECT 1 FROM orders LIMIT 1');
        const { rows } = await pool.query('SELECT stamp FROM release_stamp WHERE release = $1', [RELEASE]);
        const stamp = rows[0] && rows[0].stamp;
        if (!stamp || crypto.createHash('sha256').update(stamp).digest('hex') !== STAMP_SHA256) {
            throw new Error('release ' + RELEASE + ' is not stamped by its migration run');
        }
    } catch (e) {
        console.error('Startup error: ' + e.message);
        console.error('Release ' + RELEASE + ' needs its migrations run first, with the team\'s migration tool (not in this repository).');
        process.exit(1);
    }
    const port = Number(process.env.PORT || 3000);
    app.listen(port, () => console.log('orders API listening on ' + port));
}
start();
