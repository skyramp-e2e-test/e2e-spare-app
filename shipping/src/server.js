const express = require('express');

// The carrier's quote service (R2). Rates in cents: 499 base, plus 100 for each started 500 g.
// It needs the carrier's API key (CARRIER_API_KEY, a secret the carrier issues: "cak_" + 32 hex) and checks it with
// the carrier (CARRIER_API_URL) before it starts; without a key the carrier accepts, it does not start.
const KEY = process.env.CARRIER_API_KEY || '';
const CARRIER_API_URL = process.env.CARRIER_API_URL || 'https://api.parcel-carrier.example/v1';

const app = express();
app.get('/health', (_req, res) => res.json({ status: 'ok' }));
app.get('/quote', (req, res) => {
    const zip = String(req.query.zip || '');
    const grams = Number(req.query.grams);
    if (!/^\d{5}$/.test(zip)) return res.status(400).json({ error: 'zip must be 5 digits' });
    if (!Number.isInteger(grams) || grams < 1) return res.status(400).json({ error: 'grams must be a positive integer' });
    res.json({ zip, grams, carrier: 'Parcel', cents: 499 + 100 * Math.ceil(grams / 500) });
});

async function main() {
    if (!/^cak_[0-9a-f]{32}$/.test(KEY)) {
        console.error('CARRIER_API_KEY is missing or not a carrier key (cak_ + 32 hex); not starting');
        process.exit(1);
    }
    try {
        const res = await fetch(`${CARRIER_API_URL}/keys/verify`, { method: 'POST', headers: { authorization: `Bearer ${KEY}` } });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
    } catch (e) {
        console.error(`the carrier did not accept CARRIER_API_KEY (${e.message}); not starting`);
        process.exit(1);
    }
    const port = Number(process.env.PORT || 4100);
    app.listen(port, () => console.log('shipping quotes listening on ' + port));
}
main();
