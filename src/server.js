const express = require('express');

const NEW_CHECKOUT = process.env.FEATURE_NEW_CHECKOUT === 'on';
const app = express();
app.use(express.json());
const cart = [];

app.get('/health', (_req, res) => res.json({ status: 'ok', newCheckout: NEW_CHECKOUT }));
app.get('/', (_req, res) => res.type('html').send('<h1>Store</h1><p><a href="/checkout">Checkout</a></p>'));
app.get('/api/cart', (_req, res) => res.json({ items: cart }));
app.post('/api/cart', (req, res) => {
    const { name, price } = req.body || {};
    if (!name || !Number.isInteger(price) || price < 0) return res.status(400).json({ error: 'name and a whole price in cents are required' });
    cart.push({ name, price });
    res.status(201).json({ name, price });
});
// The new checkout page is served only with FEATURE_NEW_CHECKOUT=on.
app.get('/checkout', (_req, res) => {
    if (!NEW_CHECKOUT) return res.status(404).type('html').send('<h1>Not found</h1>');
    res.type('html').send("<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\"><title>Checkout</title></head><body>\n<h1>Checkout</h1>\n<ul id=\"cart\"></ul>\n<label>Promo code <input id=\"promo\" name=\"promo\"></label>\n<p id=\"promo-note\"></p>\n<p>Total: <strong id=\"total\">$0.00</strong></p>\n<button id=\"pay\" type=\"button\">Place order</button>\n<p id=\"status\" role=\"status\"></p>\n<script>\nasync function load() {\n  const { items } = await (await fetch('/api/cart')).json();\n  document.getElementById('cart').innerHTML = items.map((i) => '<li>' + i.name + ' - $' + (i.price / 100).toFixed(2) + '</li>').join('');\n  let total = items.reduce((s, i) => s + i.price, 0);\n  const code = (document.getElementById('promo').value || '').trim().toUpperCase();\n  document.getElementById('promo-note').textContent = code === 'SAVE10' ? '10% off applied' : (code ? 'Unknown code' : '');\n  if (code === 'SAVE10') total = Math.round(total * 0.9);\n  document.getElementById('total').textContent = '$' + (total / 100).toFixed(2);\n}\ndocument.getElementById('pay').addEventListener('click', () => { document.getElementById('status').textContent = 'Order placed'; });\ndocument.getElementById('promo').addEventListener('input', load);\nload();\n</script></body></html>");
});

const port = Number(process.env.PORT || 3000);
app.listen(port, () => console.log('store listening on ' + port + ', new checkout ' + (NEW_CHECKOUT ? 'on' : 'off')));
