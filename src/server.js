const express = require('express');
const crypto = require('crypto');
const { Pool } = require('pg');

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const app = express();
app.use(express.json());

// Session store: Redis when REDIS_URL is set, else memory.
let store;
async function makeStore() {
    if (!process.env.REDIS_URL) { const m = new Map(); return { kind: 'memory', get: async (k) => m.get(k), set: async (k, v) => m.set(k, v) }; }
    const { createClient } = require('redis');
    const c = createClient({ url: process.env.REDIS_URL });
    await c.connect();
    return { kind: 'redis', get: (k) => c.get('sess:' + k), set: (k, v) => c.set('sess:' + k, v, { EX: 3600 }) };
}

app.get('/health', (_req, res) => res.json({ status: 'ok', sessions: store.kind }));
app.post('/api/sessions', async (req, res) => {
    if (!req.body || !req.body.name) return res.status(400).json({ error: 'name is required' });
    const id = crypto.randomUUID();
    await store.set(id, req.body.name);
    await pool.query('INSERT INTO signins (name) VALUES ($1)', [req.body.name]);
    res.status(201).json({ session: id });
});
app.get('/api/sessions/:id', async (req, res) => {
    const name = await store.get(req.params.id);
    if (!name) return res.status(404).json({ error: 'no such session' });
    res.json({ session: req.params.id, name });
});
app.get('/api/items', async (_req, res) => res.json({ items: (await pool.query('SELECT id, name FROM signins ORDER BY id')).rows }));
app.post('/api/items', async (req, res) => {
    if (!req.body || !req.body.name) return res.status(400).json({ error: 'name is required' });
    res.status(201).json((await pool.query('INSERT INTO signins (name) VALUES ($1) RETURNING id, name', [req.body.name])).rows[0]);
});

(async () => {
    store = await makeStore();
    await pool.query('CREATE TABLE IF NOT EXISTS signins (id serial PRIMARY KEY, name text NOT NULL)');
    const port = Number(process.env.PORT || 3000);
    app.listen(port, () => console.log('sessions API listening on ' + port + ', sessions in ' + store.kind));
})().catch((e) => { console.error('Startup error: ' + e.message); process.exit(1); });
