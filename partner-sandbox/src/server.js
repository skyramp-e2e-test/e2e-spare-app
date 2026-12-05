// Partner sandbox: a test server that stands in for the partner API. Accepts a charge from any caller whose key has
// the partner's format (ptk_ + 32 hex). Test only.
const http = require('http');
const KEY = /^Bearer ptk_[0-9a-f]{32}$/;
let n = 0;
http.createServer((req, res) => {
    if (req.url === '/health') { res.writeHead(200, { 'content-type': 'application/json' }); return res.end('{"status":"ok"}'); }
    if (req.method === 'POST' && req.url === '/v2/charges') {
        if (!KEY.test(req.headers.authorization || '')) { res.writeHead(401, { 'content-type': 'application/json' }); return res.end('{"error":"invalid partner key"}'); }
        let body = '';
        req.on('data', (c) => (body += c));
        return req.on('end', () => {
            const amount = (JSON.parse(body || '{}').amount) || 0;
            res.writeHead(201, { 'content-type': 'application/json' });
            res.end(JSON.stringify({ id: 'ch_sandbox_' + ++n, amount, status: 'succeeded', sandbox: true }));
        });
    }
    res.writeHead(404); res.end();
}).listen(4500, () => console.log('partner sandbox on 4500'));
