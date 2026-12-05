const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const express = require('express');
const { Pool } = require('pg');

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const sessions = new Map(); // token -> user id (in memory)
const app = express();
app.use(express.json());

const tokenOf = (req) => {
    const auth = req.headers.authorization || '';
    if (auth.startsWith('Bearer ')) return auth.slice(7);
    const m = (req.headers.cookie || '').match(/(?:^|;\s*)session=([^;]+)/);
    return m ? m[1] : '';
};
const signedIn = (req, res, next) => {
    const userId = sessions.get(tokenOf(req));
    if (!userId) return res.status(401).json({ error: 'sign in first: POST /login' });
    req.userId = userId;
    next();
};

app.get('/health', (_req, res) => res.json({ status: 'ok' }));

app.post('/login', async (req, res) => {
    const { username, password } = req.body || {};
    if (!username || !password) return res.status(400).json({ error: 'username and password are required' });
    const r = await pool.query('SELECT id FROM users WHERE username = $1 AND password_hash = crypt($2, password_hash)', [username, password]);
    if (!r.rows.length) return res.status(401).json({ error: 'wrong username or password' });
    const token = crypto.randomBytes(24).toString('hex');
    sessions.set(token, r.rows[0].id);
    res.cookie('session', token, { httpOnly: true, sameSite: 'lax' }).json({ token });
});
app.post('/logout', (req, res) => {
    sessions.delete(tokenOf(req));
    res.clearCookie('session').status(204).end();
});

app.get('/me', signedIn, async (req, res) => res.json((await pool.query('SELECT id, username FROM users WHERE id = $1', [req.userId])).rows[0]));
app.get('/products', signedIn, async (_req, res) => res.json({ products: (await pool.query('SELECT id, sku, name, price FROM products ORDER BY id')).rows }));
app.get('/orders', signedIn, async (_req, res) => res.json({
    orders: (await pool.query('SELECT o.id, p.sku, p.name, o.qty, o.status, p.price * o.qty AS total FROM orders o JOIN products p ON p.id = o.product_id ORDER BY o.id')).rows,
}));

(async () => {
    await pool.query(fs.readFileSync(path.join(__dirname, '..', 'scripts', 'schema.sql'), 'utf8'));
    const port = Number(process.env.PORT || 3000);
    app.listen(port, () => console.log('orders API listening on ' + port));
})().catch((e) => { console.error('Startup error: ' + e.message); process.exit(1); });
