const express = require('express');
const { Pool } = require('pg');
const config = require('./config');

const pool = new Pool({ ...config.database, connectionTimeoutMillis: 5000 });
const app = express();
app.use(express.json());

app.get('/health', (_req, res) => res.json({ status: 'ok', profile: config.profile }));
app.get('/api/items', async (_req, res) => res.json({ items: (await pool.query('SELECT id, name FROM notes ORDER BY id')).rows }));
app.post('/api/items', async (req, res) => {
    if (!req.body || !req.body.name) return res.status(400).json({ error: 'name is required' });
    res.status(201).json((await pool.query('INSERT INTO notes (name) VALUES ($1) RETURNING id, name', [req.body.name])).rows[0]);
});

(async () => {
    console.log('profile ' + config.profile + ', database host ' + config.database.host);
    await pool.query('CREATE TABLE IF NOT EXISTS notes (id serial PRIMARY KEY, name text NOT NULL)');
    const port = Number(process.env.PORT || 3000);
    app.listen(port, () => console.log('notes API listening on ' + port));
})().catch((e) => { console.error('Startup error: ' + e.message); process.exit(1); });
