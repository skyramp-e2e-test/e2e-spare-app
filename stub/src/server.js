// PayGate stand-in: accepts every charge. Test only.
const http = require('http');
let n = 0;
http.createServer((req, res) => {
    if (req.url === '/health') { res.writeHead(200); return res.end('ok'); }
    if (req.method === 'POST' && req.url === '/v2/charges') {
        let body = '';
        req.on('data', (c) => (body += c));
        return req.on('end', () => {
            const amount = (JSON.parse(body || '{}').amount) || 0;
            res.writeHead(201, { 'content-type': 'application/json' });
            res.end(JSON.stringify({ id: 'ch_stub_' + ++n, amount, status: 'succeeded', stub: true }));
        });
    }
    res.writeHead(404); res.end();
}).listen(4010, () => console.log('payments stub on 4010'));
