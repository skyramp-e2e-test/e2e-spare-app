const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.env.PORT || 8080);
const API_URL = new URL(process.env.API_URL || 'http://localhost:3000');
const PUBLIC = path.join(__dirname, '..', 'public');

http.createServer((req, res) => {
    if (req.url === '/health') { res.writeHead(200, { 'content-type': 'application/json' }); return res.end('{"status":"ok"}'); }
    if (req.url.startsWith('/api/')) {
        const up = http.request({ hostname: API_URL.hostname, port: API_URL.port, path: req.url, method: req.method, headers: req.headers }, (r) => {
            res.writeHead(r.statusCode, r.headers); r.pipe(res);
        });
        up.on('error', (e) => { res.writeHead(502, { 'content-type': 'application/json' }); res.end(JSON.stringify({ error: 'api unreachable: ' + e.code })); });
        return req.pipe(up);
    }
    const file = path.join(PUBLIC, req.url === '/' ? 'index.html' : path.normalize(req.url).replace(/^([.][.][/\\])+/, ''));
    fs.readFile(file, (err, body) => {
        if (err) { res.writeHead(404); return res.end('Not found'); }
        const type = file.endsWith('.html') ? 'text/html' : file.endsWith('.css') ? 'text/css' : 'application/javascript';
        res.writeHead(200, { 'content-type': type }); res.end(body);
    });
}).listen(PORT, () => console.log('web listening on ' + PORT + ', API at ' + API_URL.origin));
