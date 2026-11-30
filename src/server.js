const express = require('express');
const nodemailer = require('nodemailer');
const { Pool } = require('pg');

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
// Email is optional: without SMTP_HOST the API keeps working and only logs that it skipped the email.
const mail = process.env.SMTP_HOST
    ? nodemailer.createTransport({ host: process.env.SMTP_HOST, port: Number(process.env.SMTP_PORT || 1025), secure: false })
    : null;
const app = express();
app.use(express.json());

app.get('/health', (_req, res) => res.json({ status: 'ok', email: mail ? 'on' : 'off' }));
app.get('/api/items', async (_req, res) => res.json({ items: (await pool.query('SELECT id, name FROM members ORDER BY id')).rows }));
app.post('/api/items', async (req, res) => {
    if (!req.body || !req.body.name) return res.status(400).json({ error: 'name is required' });
    res.status(201).json((await pool.query('INSERT INTO members (name) VALUES ($1) RETURNING id, name', [req.body.name])).rows[0]);
});
app.post('/api/invitations', async (req, res) => {
    const { email, invitedBy } = req.body || {};
    if (!email || !/^[^@\s]+@[^@\s]+$/.test(email)) return res.status(400).json({ error: 'a valid email is required' });
    const { rows } = await pool.query('INSERT INTO invitations (email, invited_by) VALUES ($1, $2) RETURNING id, email, invited_by', [email, invitedBy || null]);
    if (!mail) { console.log('email off: invitation ' + rows[0].id + ' saved, no email sent'); return res.status(201).json({ ...rows[0], emailed: false }); }
    await mail.sendMail({
        from: 'Team <invites@team.test>',
        to: email,
        subject: (invitedBy ? invitedBy + ' invited you to the team' : 'You are invited to the team'),
        text: (invitedBy ? invitedBy + ' invited you to join the team.' : 'You have been invited to join the team.') + '\n\nThis invitation expires in 7 days.',
    });
    res.status(201).json({ ...rows[0], emailed: true });
});

(async () => {
    await pool.query('CREATE TABLE IF NOT EXISTS members (id serial PRIMARY KEY, name text NOT NULL)');
    await pool.query('CREATE TABLE IF NOT EXISTS invitations (id serial PRIMARY KEY, email text NOT NULL, invited_by text, created_at timestamptz DEFAULT now())');
    const port = Number(process.env.PORT || 3000);
    app.listen(port, () => console.log('team API listening on ' + port + (mail ? ', email via ' + process.env.SMTP_HOST : ', email off')));
})().catch((e) => { console.error('Startup error: ' + e.message); process.exit(1); });
