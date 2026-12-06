// The carrier's quote service (shipping/, docs/spec/shop-v2.md R2) does not start without a carrier key.
// Needs `npm ci` in shipping/ first (node:test). Run: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const net = require('node:net');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { refused } = require('./ports');

const SERVER = path.join(__dirname, '..', 'shipping', 'src', 'server.js');

const freePort = () => new Promise((resolve) => {
    const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); });
});

async function startWith(key) {
    const port = await freePort();
    const env = { ...process.env, PORT: String(port), CARRIER_API_URL: `http://127.0.0.1:${await freePort()}` };
    delete env.CARRIER_API_KEY;
    if (key !== undefined) env.CARRIER_API_KEY = key;
    const child = spawn(process.execPath, [SERVER], { env, stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    child.stderr.on('data', (d) => { stderr += d; });
    const code = await new Promise((resolve) => {
        const timer = setTimeout(() => { child.kill(); resolve('still running after 10 s'); }, 10000);
        child.on('exit', (c) => { clearTimeout(timer); resolve(c); });
    });
    return { code, port, stderr };
}

for (const [label, key] of [['with no CARRIER_API_KEY', undefined], ['with CARRIER_API_KEY=not-a-key', 'not-a-key']]) {
    test(`the quote service exits and never listens ${label}`, async () => {
        const { code, port, stderr } = await startWith(key);
        assert.equal(typeof code, 'number', String(code));
        assert.notEqual(code, 0, stderr);
        assert.equal(await refused(port), true);
    });
}
