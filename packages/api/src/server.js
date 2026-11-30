const express = require('express');

const app = express();
app.use(express.json());
const items = [];

app.get('/health', (_req, res) => res.json({ status: 'ok' }));
app.get('/api/items', (_req, res) => res.json({ items }));
app.post('/api/items', (req, res) => {
    if (!req.body || !req.body.name) return res.status(400).json({ error: 'name is required' });
    const item = { id: items.length + 1, name: req.body.name };
    items.push(item);
    res.status(201).json(item);
});

const port = Number(process.env.PORT || 3000);
app.listen(port, () => console.log('tasks API listening on ' + port));
