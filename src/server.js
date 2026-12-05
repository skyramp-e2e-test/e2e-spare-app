const fs = require('fs');
const path = require('path');
const express = require('express');

const FLAG = path.join(__dirname, '..', 'HEALTH_BREAK');
const notes = [{ id: 1, text: 'First note' }];
const app = express();
app.use(express.json());

app.use((_req, res, next) => {
    if (fs.existsSync(FLAG)) return res.status(500).json({ error: 'service unavailable' });
    next();
});
app.get('/health', (_req, res) => res.json({ status: 'ok' }));
app.get('/api/notes', (_req, res) => res.json({ notes }));
app.post('/api/notes', (req, res) => {
    if (!req.body || !req.body.text) return res.status(400).json({ error: 'text is required' });
    const note = { id: notes.length + 1, text: req.body.text };
    notes.push(note);
    res.status(201).json(note);
});

const port = Number(process.env.PORT || 3000);
app.listen(port, () => console.log('notes API listening on ' + port));
