const express = require('express');

// The carrier's quote service (R2). Rates in cents: 499 base, plus 100 for each started 500 g.
const app = express();

app.get('/health', (_req, res) => res.json({ status: 'ok' }));
app.get('/quote', (req, res) => {
    const zip = String(req.query.zip || '');
    const grams = Number(req.query.grams);
    if (!/^\d{5}$/.test(zip)) return res.status(400).json({ error: 'zip must be 5 digits' });
    if (!Number.isInteger(grams) || grams < 1) return res.status(400).json({ error: 'grams must be a positive integer' });
    res.json({ zip, grams, carrier: 'Parcel', cents: 499 + 100 * Math.ceil(grams / 500) });
});

const port = Number(process.env.PORT || 4100);
app.listen(port, () => console.log('shipping quotes listening on ' + port));
