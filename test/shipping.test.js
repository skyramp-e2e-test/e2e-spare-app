// Shipping quotes (docs/spec/shop-v2.md R2): what src/shipping.js asks the carrier's quote service and what it answers.
// The real quote service needs the carrier's secret key, so a local stand-in plays it here (node:test). Run: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

test('a quote sends the cart weight and zip and answers with the quote service figures', async (t) => {
    const asked = [];
    const server = http.createServer((req, res) => {
        asked.push(req.url);
        const q = new URL(req.url, 'http://x').searchParams;
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify({ zip: q.get('zip'), grams: Number(q.get('grams')), carrier: 'Parcel', cents: 699 }));
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    t.after(() => server.close());
    process.env.SHIPPING_URL = `http://127.0.0.1:${server.address().port}`;
    const cart = require('../src/cart');
    const shipping = require('../src/shipping');

    const c = cart.create();
    cart.addItem(c, 'MUG-1', 2);
    cart.addItem(c, 'CAP-1', 1);
    const r = await shipping.quote(c.id, '12345');

    assert.deepEqual(asked, ['/quote?zip=12345&grams=850']);
    assert.deepEqual(r, { quote: { cartId: c.id, zip: '12345', grams: 850, carrier: 'Parcel', cents: 699 } });
});
